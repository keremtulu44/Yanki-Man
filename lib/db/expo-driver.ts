/**
 * Yankı — expo-sqlite adaptörü (MOBİL)
 *
 * Bu dosya YALNIZ uygulamada import edilir. `scripts/` testleri bunu
 * import etmez (node:sqlite adaptörünü kullanır) — bu yüzden test ağacına
 * native modül girmez.
 *
 * expo-sqlite 15 davranış notları:
 *  - `runAsync` → { lastInsertRowId, changes }
 *  - `getAllAsync<T>` → T[]
 *  - `getFirstAsync<T>` → T | null
 *  - `withTransactionAsync` → BEGIN/COMMIT/ROLLBACK; İÇ İÇE ÇAĞRILMAMALI
 *    (bu yüzden SqlDriver.tx tek seviye tasarlandı)
 */
import type * as SQLite from 'expo-sqlite';
import { SqlDriver, SqlRow } from './driver';

export function createExpoDriver(db: SQLite.SQLiteDatabase): SqlDriver {
  const driver: SqlDriver = {
    async exec(sql: string) {
      await db.execAsync(sql);
    },

    async run(sql: string, params: unknown[] = []) {
      const res = await db.runAsync(sql, params as any[]);
      return { changes: Number(res?.changes ?? 0) };
    },

    async all<T = SqlRow>(sql: string, params: unknown[] = []) {
      return (await db.getAllAsync(sql, params as any[])) as unknown as T[];
    },

    async one<T = SqlRow>(sql: string, params: unknown[] = []) {
      const row = await db.getFirstAsync(sql, params as any[]);
      return (row ?? null) as unknown as T | null;
    },

    async tx<T>(fn: (t: SqlDriver) => Promise<T>): Promise<T> {
      // Aynı driver'ı veriyoruz: expo-sqlite transaction'ı bağlantı düzeyinde
      // tutar, dolayısıyla iç çağrılar aynı bağlantıyı kullanmalı.
      // withTransactionAsync Promise<void> döner → sonucu dışarı taşıyoruz.
      let out!: T;
      await db.withTransactionAsync(async () => {
        out = await fn(driver);
      });
      return out;
    },
  };
  return driver;
}
