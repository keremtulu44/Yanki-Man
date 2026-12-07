/**
 * Fail-closed facades used when SQLite belongs to a newer/failed schema.
 * The native connection is also put in PRAGMA query_only mode; this facade
 * prevents callers from using its write APIs or turning that pragma off.
 */
import type { SqlDriver } from './driver';

const READ_QUERY_METHODS = new Set([
  'getAllAsync',
  'getFirstAsync',
  'getEachAsync',
  'getAllSync',
  'getFirstSync',
  'getEachSync',
]);

/**
 * The old-schema compatibility path does not need PRAGMA/CTE/multi-statement
 * reads. Restricting it to one plain SELECT also prevents a read API from
 * being used to execute `PRAGMA query_only = OFF` or DML with RETURNING.
 */
export function isReadOnlySelect(sql: string): boolean {
  return /^\s*SELECT\b/i.test(sql) && !sql.includes(';');
}

function assertReadOnlySelect(sql: unknown, reason: () => string): asserts sql is string {
  if (typeof sql !== 'string' || !isReadOnlySelect(sql)) throw new Error(reason());
}

export function createReadOnlyDatabaseFacade<T extends object>(
  database: T,
  reason: () => string
): T {
  return new Proxy(database, {
    ownKeys(target) {
      return Reflect.ownKeys(target).filter((property) => property !== 'nativeDatabase');
    },
    getOwnPropertyDescriptor(target, property) {
      if (property === 'nativeDatabase') return undefined;
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
    get(target, property) {
      // expo-sqlite stores the native handle in a TypeScript-private property.
      // Do not hand it out through an `as any` escape hatch.
      if (property === 'nativeDatabase') return undefined;
      const value = Reflect.get(target, property, target);
      if (typeof value !== 'function') return value;
      if (typeof property === 'string' && READ_QUERY_METHODS.has(property)) {
        if (property === 'getEachAsync' || property === 'getEachSync') {
          return (sql: string, ...args: unknown[]) => {
            assertReadOnlySelect(sql, reason);
            return Reflect.apply(value, target, [sql, ...args]);
          };
        }
        if (property.endsWith('Sync')) {
          return (sql: string, ...args: unknown[]) => {
            assertReadOnlySelect(sql, reason);
            return Reflect.apply(value, target, [sql, ...args]);
          };
        }
        return async (sql: string, ...args: unknown[]) => {
          assertReadOnlySelect(sql, reason);
          return await Reflect.apply(value, target, [sql, ...args]);
        };
      }
      return (..._args: unknown[]) => {
        const error = new Error(reason());
        if (typeof property === 'string' && property.endsWith('Sync')) throw error;
        return Promise.reject(error);
      };
    },
  });
}

export function createReadOnlyDriver(driver: SqlDriver, reason: () => string): SqlDriver {
  const rejectWrite = async (): Promise<never> => {
    throw new Error(reason());
  };
  const read = async <T>(sql: string, query: () => Promise<T>): Promise<T> => {
    assertReadOnlySelect(sql, reason);
    return query();
  };
  return {
    exec: rejectWrite,
    run: rejectWrite,
    all: <T>(sql: string, params?: unknown[]) =>
      read(sql, () => driver.all<T>(sql, params)),
    one: <T>(sql: string, params?: unknown[]) =>
      read(sql, () => driver.one<T>(sql, params)),
    tx: rejectWrite,
  };
}
