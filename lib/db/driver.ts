/**
 * Yankı — SQL sürücüsü sözleşmesi
 *
 * Amaç: AYNI SQL ve AYNI davranış kodunun hem telefonda (expo-sqlite) hem de
 * testte (node:sqlite) çalışması. Böylece "testte geçti" ile "cihazda geçti"
 * arasındaki boşluk, en azından SQL katmanında kapanır.
 *
 * KURAL: Bu dosyanın import ağacına ASLA `node:sqlite` girmez.
 * Sadece `scripts/` altındaki testler node adaptörünü kullanır.
 *
 * İki API bilinçli olarak eşitlendi:
 *   - expo-sqlite:  db.runAsync / getAllAsync / getFirstAsync / withTransactionAsync / execAsync
 *   - node:sqlite:  prepare().run() / .all() / .get() + BEGIN/COMMIT (wrap edilir)
 *
 * `?` parametre bağlama ve `named` parametre kullanımı iki tarafta da aynıdır.
 */

export interface SqlRow {
  [key: string]: unknown;
}

export interface SqlDriver {
  /** CREATE / PRAGMA gibi çoklu ifade çalıştırır. Sonuç dönmez. */
  exec(sql: string): Promise<void>;

  /** Tek satır yazar (INSERT/UPDATE/DELETE). Etkilenen satır sayısını döner. */
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;

  /** Birden çok satır okur. */
  all<T = SqlRow>(sql: string, params?: unknown[]): Promise<T[]>;

  /** Tek satır (veya null) okur. */
  one<T = SqlRow>(sql: string, params?: unknown[]): Promise<T | null>;

  /**
   * Atomik blok. `fn` içinde hata olursa TAMAMI geri alınır.
   * İç içe çağrılmaz — tasarım gereği tek seviye.
   */
  tx<T>(fn: (t: SqlDriver) => Promise<T>): Promise<T>;
}
