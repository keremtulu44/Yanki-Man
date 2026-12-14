/**
 * Yankı — migrasyon yürütücüsü
 *
 * Her migrasyon TEK bir transaction içinde çalışır:
 *   BEGIN → DDL → PRAGMA user_version = N → COMMIT
 *
 * DDL başarısız olursa hem tablolar hem `user_version` geri alınır. Böylece
 * yarı uygulanmış şema kalmaz.
 *
 * PRAGMA user_version transaction içinde çalışır (SQLite bunu destekler).
 */
import { SqlDriver } from './driver';
import { SCHEMA_VERSION, pendingMigrations, MIGRATIONS } from './schema';

export interface MigrationResult {
  from: number;
  to: number;
  applied: number[];
}

/** Mevcut şema sürümünü okur. Tablo yoksa 0 döner. */
export async function readSchemaVersion(d: SqlDriver): Promise<number> {
  try {
    const row = await d.one<{ user_version: number }>('PRAGMA user_version');
    const v = row ? Number(row.user_version) : 0;
    return Number.isFinite(v) ? v : 0;
  } catch {
    return 0;
  }
}

/**
 * Bekleyen migrasyonları uygular. İdempotent: ikinci çağrı 0 migrasyon uygular.
 * @param onVersion her migrasyon sonrası çağrılır (loglama/test için)
 */
export async function migrate(
  d: SqlDriver,
  onVersion?: (version: number) => void
): Promise<MigrationResult> {
  const from = await readSchemaVersion(d);
  const pending = pendingMigrations(from);
  const applied: number[] = [];

  for (const m of pending) {
    await d.tx(async (t) => {
      await t.exec(m.sql);
      // PRAGMA parametre kabul etmez → sayısal değer, enjeksiyon riski yok.
      await t.exec(`PRAGMA user_version = ${Math.floor(m.version)}`);
    });
    applied.push(m.version);
    onVersion?.(m.version);
  }

  const to = await readSchemaVersion(d);
  return { from, to, applied };
}

/**
 * Şema onarımı: `user_version` güncel olsa bile eksik tabloları tamamlar.
 *
 * Neden gerekli: cihazda eski bir kurulumda sürüm numarası yüksek ama bir
 * tablo bloğu hiç uygulanmamış olabilir (ör. `kv`/`jobs` yok). Böyle bir
 * durumda ilk `prepareAsync` "no such table" ile reddedilir ve tüm yazma
 * yolları sessizce düşer (kullanıcı: "Oluştur çalışmıyor").
 *
 * CREATE DDL is idempotent; ALTER columns are applied only when missing.
 * A repair must never rerun already-present ALTERs from v4+ (SQLite throws
 * duplicate column) when a different legacy table is absent.
 */
export async function ensureSchema(
  d: SqlDriver,
  onRepair?: (missing: string[]) => void
): Promise<string[]> {
  const required = new Set<string>();
  const columns = new Map<string, Set<string>>();
  for (const m of MIGRATIONS) {
    for (const match of m.sql.matchAll(/CREATE TABLE IF NOT EXISTS\s+([A-Za-z_][A-Za-z0-9_]*)/gi)) required.add(match[1]);
    for (const match of m.sql.matchAll(/ALTER\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s+ADD\s+COLUMN\s+([A-Za-z_][A-Za-z0-9_]*)/gi)) {
      const key = match[1].toLowerCase();
      if (!columns.has(key)) columns.set(key, new Set());
      columns.get(key)!.add(match[2].toLowerCase());
    }
  }
  const missing: string[] = [];
  for (const name of required) {
    const row = await d.one<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' AND name = ?",
      [name]
    );
    if (!row) { missing.push(name); continue; }
    const expected = columns.get(name.toLowerCase());
    if (expected) {
      const present = await d.all<{ name: string }>(`PRAGMA table_info(${name})`);
      const names = new Set(present.map((item) => item.name.toLowerCase()));
      for (const column of expected) if (!names.has(column)) missing.push(`${name}.${column}`);
    }
  }
  if (!missing.length) return [];
  await d.tx(async (t) => {
    for (const m of MIGRATIONS) {
      for (const statement of m.sql.split(';').map((item) => item.trim()).filter(Boolean)) {
        const alter = statement.match(/^ALTER\s+TABLE\s+([A-Za-z_][A-Za-z0-9_]*)\s+ADD\s+COLUMN\s+([A-Za-z_][A-Za-z0-9_]*)/i);
        if (alter) {
          const columns = await t.all<{ name: string }>(`PRAGMA table_info(${alter[1]})`);
          if (columns.some((column) => column.name.toLowerCase() === alter[2].toLowerCase())) continue;
        }
        await t.exec(statement);
      }
    }
  });
  onRepair?.(missing);
  return missing;
}

/**
 * Uygulamanın beklediği şema sürümü ile DB'deki sürüm uyuşuyor mu?
 * Uyuşmazsa (ör. çok eski APK açtı) hangi tarafın geride olduğunu söyler.
 */
export function schemaCompatible(dbVersion: number): { ok: boolean; reason?: string } {
  if (dbVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      reason: `Veritabanı daha yeni (v${dbVersion} > v${SCHEMA_VERSION}). Bu uygulama sürümü veriyi bozmamak için yazma yapmamalı.`,
    };
  }
  return { ok: true };
}
