/**
 * Yankı — node:sqlite adaptörü (YALNIZ TEST)
 *
 * Bu dosya `scripts/` altındadır ve mobil uygulamanın import ağacına
 * GİRMEZ. Uygulama `lib/db/expo-driver.ts` kullanır.
 *
 * Amaç: aynı DDL, aynı SQL, aynı davranış sözleşmesini gerçek bir SQLite
 * üzerinde test etmek. Node 22'de `node:sqlite` yerleşiktir (deneysel).
 *
 * Fark: node:sqlite senkron; bu adaptör Promise döner (sözleşme aynı kalsın).
 */
import { SqlDriver, SqlRow } from '../../lib/db/driver';

/**
 * node:sqlite yalnız Node >= 22.5'te var. Daha eski sürümde hata mesajı
 * "Cannot find module" olur ve sebebi anlaşılmaz — burada AÇIK söylüyoruz.
 */
function loadSqlite(): typeof import('node:sqlite') {
  const [major, minor] = process.versions.node.split('.').map(Number);
  if (major < 22 || (major === 22 && minor < 5)) {
    throw new Error(
      `Bu testler Node >= 22.5 gerektirir (node:sqlite). ` +
        `Mevcut: v${process.versions.node}. CI'da node-version '22' kullanın.`
    );
  }
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  return require('node:sqlite') as typeof import('node:sqlite');
}

const { DatabaseSync } = loadSqlite();

export function createNodeDriver(file = ':memory:'): SqlDriver & { close: () => void } {
  const db = new DatabaseSync(file);

  const driver: SqlDriver = {
    async exec(sql: string) {
      db.exec(sql);
    },

    async run(sql: string, params: unknown[] = []) {
      const stmt = db.prepare(sql);
      const res = stmt.run(...(params as any[]));
      return { changes: Number(res?.changes ?? 0) };
    },

    async all<T = SqlRow>(sql: string, params: unknown[] = []) {
      const stmt = db.prepare(sql);
      return (stmt.all(...(params as any[])) as unknown) as T[];
    },

    async one<T = SqlRow>(sql: string, params: unknown[] = []) {
      const stmt = db.prepare(sql);
      const row = stmt.get(...(params as any[]));
      return (row ?? null) as unknown as T | null;
    },

    async tx<T>(fn: (t: SqlDriver) => Promise<T>) {
      db.exec('BEGIN');
      try {
        const out = await fn(driver);
        db.exec('COMMIT');
        return out;
      } catch (e) {
        try {
          db.exec('ROLLBACK');
        } catch {}
        throw e;
      }
    },
  };

  return { ...driver, close: () => db.close() };
}
