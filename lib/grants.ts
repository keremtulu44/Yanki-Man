/**
 * Yankı — önceden verilmiş yetki (grant)
 *
 * Neden gerekli: `source:'routine'` veya `source:'ai'` tek başına yazma
 * işlemini onaysız yapma hakkı VERMEMELİ. Ama kullanıcı "not biçimini
 * düzeltmeyi bir daha sormayı bırak" derse sürekli onay istemek de anlamsız.
 *
 * Çözüm: açık, aksiyon-bazlı, süreli, geri alınabilir grant.
 *  - Varsayılan: grant YOK (fail-closed).
 *  - Yalnız `write` aksiyonlarına verilebilir.
 *  - Süre dolunca kendiliğinden geçersiz.
 *  - `revokeGrants` her zaman çağrılabilir.
 *
 * Saklama: `kv` tablosu (gizli değil; kullanıcı ayarı).
 */
import { SqlDriver } from './db/driver';

const KEY = 'grant.actions';

export interface Grant {
  actionId: string;
  /** Bitiş zamanı (epoch ms). 0 = süresiz (önerilmez). */
  until: number;
  grantedAt: number;
}

export interface GrantStore {
  list(): Promise<Grant[]>;
  isGranted(actionId: string, now?: number): Promise<boolean>;
  grant(actionId: string, ttlMs: number, now?: number): Promise<Grant>;
  revoke(actionId: string): Promise<void>;
  revokeAll(): Promise<void>;
}

async function readAll(d: SqlDriver): Promise<Grant[]> {
  const row = await d.one<{ value: string }>('SELECT value FROM kv WHERE key = ?', [KEY]);
  if (!row) return [];
  try {
    const parsed = JSON.parse(String(row.value));
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (g: any) =>
        g && typeof g.actionId === 'string' && typeof g.until === 'number' && typeof g.grantedAt === 'number'
    );
  } catch {
    return [];
  }
}

async function writeAll(d: SqlDriver, grants: Grant[], now: number): Promise<void> {
  await d.run(
    `INSERT INTO kv (key, value, updatedAt) VALUES (?,?,?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updatedAt = excluded.updatedAt`,
    [KEY, JSON.stringify(grants), now]
  );
}

export function createGrantStore(d: SqlDriver): GrantStore {
  return {
    list: () => readAll(d),

    async isGranted(actionId, now = Date.now()) {
      const all = await readAll(d);
      const g = all.find((x) => x.actionId === actionId);
      if (!g) return false;
      if (g.until !== 0 && g.until <= now) {
        // süresi dolmuş → temizle
        await writeAll(d, all.filter((x) => x.actionId !== actionId), now);
        return false;
      }
      return true;
    },

    async grant(actionId, ttlMs, now = Date.now()) {
      const all = await readAll(d);
      const g: Grant = { actionId, until: ttlMs > 0 ? now + ttlMs : 0, grantedAt: now };
      const next = all.filter((x) => x.actionId !== actionId).concat(g);
      await writeAll(d, next, now);
      return g;
    },

    async revoke(actionId) {
      const all = await readAll(d);
      await writeAll(d, all.filter((x) => x.actionId !== actionId), Date.now());
    },

    async revokeAll() {
      await writeAll(d, [], Date.now());
    },
  };
}
