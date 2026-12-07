/**
 * Newer-schema protection: SQLite itself, raw SQL APIs, prepared statements,
 * the exported database facade, and the read-only driver all fail closed.
 */
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createReadOnlyDatabaseFacade, createReadOnlyDriver } from '../lib/db/read-only';
import { schemaCompatible } from '../lib/db/migrate';
import { SCHEMA_VERSION } from '../lib/db/schema';
import { createNodeDriver } from './support/node-sqlite-driver';

async function main() {
  const native = new DatabaseSync(':memory:');
  native.exec(`CREATE TABLE keep_me (value TEXT NOT NULL); INSERT INTO keep_me VALUES ('user data');`);
  native.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  const version = Number(native.prepare('PRAGMA user_version').get()?.user_version);
  assert.equal(version, SCHEMA_VERSION + 1);
  assert.equal(schemaCompatible(version).ok, false, 'higher user_version must be incompatible');

  // The SQLite connection guard blocks ordinary, prepared, RETURNING, DDL,
  // and user_version writes even if a caller reaches SQL directly.
  native.exec('PRAGMA query_only = ON');
  const blockedSql: Array<[string, () => unknown]> = [
    ['INSERT', () => native.prepare("INSERT INTO keep_me VALUES ('bad')").run()],
    ['UPDATE', () => native.prepare("UPDATE keep_me SET value = 'bad'").run()],
    ['DELETE', () => native.exec('DELETE FROM keep_me')],
    ['DELETE RETURNING', () => native.prepare('DELETE FROM keep_me RETURNING value').all()],
    ['DDL', () => native.exec('CREATE TABLE must_not_exist (value TEXT)')],
    ['user_version', () => native.exec('PRAGMA user_version = 0')],
  ];
  for (const [label, attempt] of blockedSql) {
    assert.throws(attempt, /readonly database/i, `${label} must be rejected by query_only`);
  }
  assert.equal(native.prepare('SELECT value FROM keep_me').get()?.value, 'user data');
  assert.equal(Number(native.prepare('PRAGMA user_version').get()?.user_version), version);
  assert.equal(native.prepare("SELECT name FROM sqlite_master WHERE name='must_not_exist'").get(), undefined);

  // SQLite's query_only flag alone is not a security boundary: a raw SQL call
  // can switch it back off. The exported facade must therefore reject the
  // PRAGMA through otherwise-read-shaped methods too.
  const rawToggle = new DatabaseSync(':memory:');
  rawToggle.exec('PRAGMA query_only = ON');
  rawToggle.exec('PRAGMA query_only = OFF');
  assert.equal(Number(rawToggle.prepare('PRAGMA query_only').get()?.query_only), 0);
  rawToggle.close();

  // A raw caller can toggle query_only itself, so getDB's public facade also
  // blocks every mutating Expo SQLite entry point (including that PRAGMA).
  const reached: string[] = [];
  const fakeDb = {
    databasePath: ':memory:',
    options: {},
    nativeDatabase: { execAsync: async (sql: string) => reached.push(`native:${sql}`) },
    async getAllAsync(sql: string) { reached.push(`read:${sql}`); return [{ value: 'readable' }]; },
    async getFirstAsync(sql: string) { reached.push(`read-one:${sql}`); return { value: 'readable' }; },
    async getEachAsync(sql: string) { reached.push(`read-each:${sql}`); return []; },
    getAllSync(sql: string) { reached.push(`read-sync:${sql}`); return [{ value: 'readable' }]; },
    async execAsync(sql: string) { reached.push(`exec:${sql}`); },
    async runAsync(sql: string) { reached.push(`run:${sql}`); },
    async prepareAsync(sql: string) { reached.push(`prepare:${sql}`); return { executeAsync: async () => reached.push('execute') }; },
    async withTransactionAsync(task: () => Promise<void>) { reached.push('transaction'); await task(); },
    async closeAsync() { reached.push('close'); },
    execSync(sql: string) { reached.push(`execSync:${sql}`); },
  };
  const facade = createReadOnlyDatabaseFacade(fakeDb, () => 'DB v4 is newer; writes disabled');
  assert.deepEqual(await facade.getAllAsync('SELECT value FROM keep_me'), [{ value: 'readable' }]);
  assert.deepEqual(await facade.getFirstAsync('SELECT value FROM keep_me'), { value: 'readable' });
  assert.equal((facade as any).nativeDatabase, undefined, 'native handle is not exposed through property access');
  assert.equal(Object.getOwnPropertyDescriptor(facade, 'nativeDatabase'), undefined, 'native handle descriptor is hidden');
  assert.equal(Reflect.ownKeys(facade).includes('nativeDatabase'), false, 'native handle is omitted from reflection');
  await assert.rejects(() => facade.getFirstAsync('PRAGMA query_only = OFF'), /DB v4 is newer/);
  await assert.rejects(() => facade.getAllAsync('DELETE FROM keep_me RETURNING value'), /DB v4 is newer/);
  assert.throws(() => facade.getAllSync('WITH q AS (SELECT 1) SELECT * FROM q'), /DB v4 is newer/);
  await assert.rejects(() => facade.execAsync('PRAGMA query_only = OFF'), /DB v4 is newer/);
  await assert.rejects(() => facade.runAsync("UPDATE keep_me SET value = 'bad'"), /DB v4 is newer/);
  await assert.rejects(() => facade.prepareAsync('DELETE FROM keep_me'), /DB v4 is newer/);
  await assert.rejects(() => facade.withTransactionAsync(async () => {}), /DB v4 is newer/);
  await assert.rejects(() => facade.closeAsync(), /DB v4 is newer/);
  assert.throws(() => facade.execSync('DELETE FROM keep_me'), /DB v4 is newer/);
  assert.equal(reached.length, 2, 'only plain SELECT methods reached the underlying handle');

  // The app's read-only SqlDriver adapter permits SELECT and rejects all its
  // write APIs, not just the high-level getDriver() guard.
  const nodeDriver = createNodeDriver();
  await nodeDriver.exec('CREATE TABLE records_safe (value TEXT); INSERT INTO records_safe VALUES (\'safe\'); PRAGMA query_only=ON');
  const readonlyDriver = createReadOnlyDriver(nodeDriver, () => 'higher schema');
  assert.equal((await readonlyDriver.one<{ value: string }>('SELECT value FROM records_safe'))?.value, 'safe');
  await assert.rejects(() => readonlyDriver.run('UPDATE records_safe SET value = \'bad\''), /higher schema/);
  await assert.rejects(() => readonlyDriver.exec('PRAGMA query_only=OFF'), /higher schema/);
  await assert.rejects(() => readonlyDriver.tx(async (tx) => tx.run('DELETE FROM records_safe')), /higher schema/);
  nodeDriver.close();
  native.close();

  console.log('✓ DB compatibility guard: raw SQL, prepared writes, transactions, and read-only facade');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
