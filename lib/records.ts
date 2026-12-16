/**
 * Yankı — sürümlü kayıtlar (not / proje / görev / geliştirme listesi)
 *
 * Tasarım kararları:
 *
 * 1) TEK TABLO, `type` ile ayrışır. Ayrı tablolar yerine tek tablo:
 *    aynı sürümleme, aynı arama, aynı yedekleme. `type` dar bir küme
 *    (`RecordType`) — DB'de CHECK kısıtı yok, kod doğrular.
 *
 * 2) `version` MONOTONİK ve koşullu güncelleme:
 *      UPDATE ... SET version = version + 1 WHERE id = ? AND version = ?
 *      → 0 satır etkilenirse ÇAKIŞMA. Kullanıcının araya giren değişikliği
 *        asla ezilmez.
 *
 * 3) SNAPSHOT yazma öncesi alınır ve AYNI TRANSACTION içindedir.
 *    Yarım kalmaz: ya hem snapshot hem güncelleme, ya hiçbiri.
 *
 * 4) GERİ ALMA = eski gövdeyi YENİ sürüm olarak yazmak.
 *    Geçmiş asla geriye doğru değişmez; her adım izlenebilir.
 *    Geri almanın kendisi de bir sürümdür → geri almanın geri alınması mümkün.
 *
 * 5) YUMUŞAK SİLME: `deletedAt`. Sert silme geri alınamaz.
 */
import { SqlDriver } from './db/driver';

export type RecordType = 'note' | 'project' | 'task' | 'backlog';
export type TaskStatus = 'open' | 'done';

export function taskStatusLabel(status: TaskStatus | null | undefined): string {
  return status === 'done' ? 'tamamlandı' : 'açık';
}

export const RECORD_TYPES: readonly RecordType[] = ['note', 'project', 'task', 'backlog'];

export function isRecordType(v: unknown): v is RecordType {
  return typeof v === 'string' && (RECORD_TYPES as readonly string[]).includes(v);
}

export interface YankiRecord {
  id: string;
  type: RecordType;
  title: string;
  body: string;
  meta: string | null;
  version: number;
  createdAt: number;
  updatedAt: number;
  archived: boolean;
  deletedAt: number | null;
  /** Task-only state; legacy tasks without a stored state are treated as open. */
  taskStatus?: TaskStatus;
}

export interface RecordVersion {
  recordId: string;
  version: number;
  snapshot: string;
  at: number;
  source: string;
}

/** Ham DB satırı → nesne. SQLite 0/1 döner, boolean'a çeviriyoruz. */
function toRecord(row: any): YankiRecord {
  return {
    id: String(row.id),
    type: row.type as RecordType,
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    meta: row.meta == null ? null : String(row.meta),
    version: Number(row.version),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
    archived: Number(row.archived) === 1,
    deletedAt: row.deletedAt == null ? null : Number(row.deletedAt),
    ...(row.type === 'task' ? { taskStatus: row.taskStatus === 'done' ? 'done' as const : 'open' as const } : {}),
  };
}

/** Deterministik kimlik — testte üretilebilir olması için dışarıdan verilebilir. */
export function newRecordId(seed?: number): string {
  const rnd = seed != null ? seed : Math.random();
  return 'r-' + Date.now().toString(36) + '-' + Math.floor(rnd * 1e9).toString(36);
}

export interface CreateRecordInput {
  type: RecordType;
  title?: string;
  body?: string;
  meta?: string | null;
  taskStatus?: TaskStatus;
  /** Verilmezse üretilir (test için sabitlenebilir) */
  id?: string;
  now?: number;
  /** İzi kimin yazdığı (audit): manual | ai | routine | system */
  source?: string;
}

/**
 * Kayıt oluşturur — ATOMİK.
 *
 * Kayıt satırı ve onun v1 sürüm izi TEK transaction içinde yazılır. Ayrı
 * yazılsalardı sürüm izi düşerse geriye "sürümü olmayan kayıt" kalırdı;
 * o kayıt sonra güncellenemez (snapshot'ı yok) ve geri alınamaz.
 *
 * v1, oluşturma anındaki HALİ yansıtır; bu yüzden geri alma v1'e dönebilir.
 * `source` ile izin kim yazdığı kayda geçer (audit).
 */
export async function createRecord(
  d: SqlDriver,
  input: CreateRecordInput
): Promise<YankiRecord> {
  if (!isRecordType(input.type)) {
    throw new Error(`Geçersiz kayıt türü: ${String(input.type)}`);
  }
  const now = input.now ?? Date.now();
  const rec: YankiRecord = {
    id: input.id ?? newRecordId(),
    type: input.type,
    title: input.title ?? '',
    body: input.body ?? '',
    meta: input.meta ?? null,
    version: 1,
    createdAt: now,
    updatedAt: now,
    archived: false,
    deletedAt: null,
    ...(input.type === 'task' ? { taskStatus: input.taskStatus ?? 'open' } : {}),
  };
  return d.tx(async (t) => {
    await t.run(
      `INSERT INTO records (id, type, title, body, meta, version, createdAt, updatedAt, archived, deletedAt, taskStatus)
       VALUES (?,?,?,?,?,?,?,?,0,NULL,?)`,
      [rec.id, rec.type, rec.title, rec.body, rec.meta, rec.version, rec.createdAt, rec.updatedAt, rec.taskStatus ?? null]
    );
    await t.run(
      `INSERT OR REPLACE INTO record_versions (recordId, version, snapshot, at, source)
       VALUES (?,?,?,?,?)`,
      [rec.id, rec.version, JSON.stringify(rec), now, input.source ?? 'manual']
    );
    return rec;
  });
}

export async function getRecord(d: SqlDriver, id: string): Promise<YankiRecord | null> {
  const row = await d.one('SELECT * FROM records WHERE id = ?', [id]);
  return row ? toRecord(row) : null;
}

export interface ListRecordsOptions {
  type?: RecordType;
  taskStatus?: TaskStatus | 'all';
  includeArchived?: boolean;
  includeDeleted?: boolean;
  limit?: number;
  offset?: number;
}

export async function listRecords(
  d: SqlDriver,
  opts: ListRecordsOptions = {}
): Promise<YankiRecord[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (opts.type) {
    where.push('type = ?');
    params.push(opts.type);
  }
  if (opts.taskStatus && opts.taskStatus !== 'all') {
    where.push("type = 'task'");
    where.push('taskStatus = ?');
    params.push(opts.taskStatus);
  }
  if (!opts.includeArchived) where.push('archived = 0');
  if (!opts.includeDeleted) where.push('deletedAt IS NULL');
  const limit = Math.max(1, Math.min(opts.limit ?? 50, 500));
  const offset = Number.isFinite(opts.offset) ? Math.max(0, Math.floor(opts.offset!)) : 0;
  params.push(limit, offset);
  const rows = await d.all(
    `SELECT * FROM records ${where.length ? 'WHERE ' + where.join(' AND ') + ' ' : ''}
     ORDER BY updatedAt DESC, id DESC LIMIT ? OFFSET ?`,
    params
  );
  return rows.map(toRecord);
}

/**
 * Türkçe metni arama için normalize eder.
 *
 * NEDEN GEREKLİ: SQLite'ın yerleşik `lower()` fonksiyonu yalnızca ASCII
 * harfleri küçültür. `lower('İlk')` → 'İlk' döner (SQLite Türkçe İ/I
 * eşlemesini bilmez). Bu yüzden `LIKE '%ilk%'` "İlk not" kaydını BULMAZ.
 * Kullanıcı için sessiz bir hata: aradığı kayıt listede çıkmaz.
 *
 * Çözüm: her iki tarafı da kodda normalize et, SQL'de de normalize edilmiş
 * gölge kolonu kullan. `searchKey()` hem yazarken hem ararken aynı kuralı
 * uygular → tutarlı.
 */
const TR_MAP: Record<string, string> = {
  İ: 'i', I: 'i', ı: 'i', i: 'i',
  Ş: 's', ş: 's', Ğ: 'g', ğ: 'g',
  Ç: 'c', ç: 'c', Ö: 'o', ö: 'o',
  Ü: 'u', ü: 'u', Â: 'a', â: 'a', Î: 'i', î: 'i', Û: 'u', û: 'u',
};

export function searchKey(text: string): string {
  let out = '';
  for (const ch of text) {
    out += TR_MAP[ch] ?? ch;
  }
  return out.toLocaleLowerCase('tr-TR');
}

/**
 * Başlık + gövdede metin araması.
 * `LIKE` yerine normalizasyon: SQLite'ta `replace()` zinciri kullanılıyor ki
 * indekslenebilir kalsın ve collation farkı sorun olmasın.
 * (Kayıt sayısı kişisel kullanımda küçük — tarama kabul edilebilir.)
 */
export async function searchRecords(
  d: SqlDriver,
  query: string,
  limit = 20,
  options: { type?: string; taskStatus?: TaskStatus | 'all'; includeArchived?: boolean; includeDeleted?: boolean; offset?: number } = {},
): Promise<YankiRecord[]> {
  const key = searchKey(query.trim());
  if (!key) return [];
  // Escape LIKE metacharacters: a user's literal % or _ is not a wildcard.
  const like = `%${key.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;
  const norm = (col: string) => {
    let sql = col;
    for (const [from, to] of Object.entries(TR_MAP)) {
      if (from !== to) sql = `replace(${sql},'${from}','${to}')`;
    }
    return `lower(${sql})`;
  };
  const filters = [
    ...(options.includeDeleted ? [] : ['deletedAt IS NULL']),
    ...(options.includeArchived ? [] : ['archived = 0']),
    ...(options.type ? ['type = ?'] : []),
    ...(options.taskStatus && options.taskStatus !== 'all' ? ["type = 'task'", 'taskStatus = ?'] : []),
    `(${norm('title')} LIKE ? ESCAPE '\\' OR ${norm('body')} LIKE ? ESCAPE '\\')`,
  ];
  const params = [
    ...(options.type ? [options.type] : []),
    ...(options.taskStatus && options.taskStatus !== 'all' ? [options.taskStatus] : []),
    like, like, Math.max(1, Math.min(limit, 100)), Number.isFinite(options.offset) ? Math.max(0, Math.floor(options.offset!)) : 0,
  ];
  const rows = await d.all(`SELECT * FROM records WHERE ${filters.join(' AND ')} ORDER BY updatedAt DESC, id DESC LIMIT ? OFFSET ?`, params);
  return rows.filter((r: any) =>
    searchKey(String(r.title ?? '')).includes(key) || searchKey(String(r.body ?? '')).includes(key)
  ).map(toRecord);
}

/** Değişiklik planı: hangi alanlar değişecek, önce/sonra. */
export interface RecordChange {
  field: 'title' | 'body' | 'meta' | 'archived' | 'taskStatus';
  before: unknown;
  after: unknown;
}

export interface RecordPatch {
  title?: string;
  body?: string;
  meta?: string | null;
  archived?: boolean;
  taskStatus?: TaskStatus | null;
}

/** Patch'i mevcut kayda uygular ve DEĞİŞEN alanları döner (saf, DB'siz). */
export function diffRecord(rec: YankiRecord, patch: RecordPatch): RecordChange[] {
  const out: RecordChange[] = [];
  if (patch.title !== undefined && patch.title !== rec.title) {
    out.push({ field: 'title', before: rec.title, after: patch.title });
  }
  if (patch.body !== undefined && patch.body !== rec.body) {
    out.push({ field: 'body', before: rec.body, after: patch.body });
  }
  if (patch.meta !== undefined && patch.meta !== rec.meta) {
    out.push({ field: 'meta', before: rec.meta, after: patch.meta });
  }
  if (patch.archived !== undefined && patch.archived !== rec.archived) {
    out.push({ field: 'archived', before: rec.archived, after: patch.archived });
  }
  if (rec.type === 'task' && patch.taskStatus !== undefined) {
    const before = rec.taskStatus ?? 'open';
    const after = patch.taskStatus ?? 'open';
    if (after !== before) out.push({ field: 'taskStatus', before, after });
  }
  return out;
}

/** Değişiklik yoksa null; varsa insan-okur tek satır özet. */
export function describeChanges(changes: RecordChange[]): string | null {
  if (changes.length === 0) return null;
  return changes
    .map((c) => {
      const fmt = (v: unknown) => c.field === 'taskStatus'
        ? taskStatusLabel(v === 'done' ? 'done' : 'open')
        : typeof v === 'boolean' ? (v ? 'evet' : 'hayır') : v == null ? '—' : String(v);
      const label = c.field === 'taskStatus' ? 'durum' : c.field;
      return `${label}: "${fmt(c.before)}" → "${fmt(c.after)}"`;
    })
    .join(' | ');
}

export type UpdateFailure = 'not_found' | 'conflict' | 'deleted';

export interface UpdateResult {
  ok: boolean;
  reason?: UpdateFailure;
  record?: YankiRecord;
  /** Çakışmada DB'deki güncel sürüm (kullanıcıya gösterilir, üzerine yazılmaz) */
  current?: YankiRecord;
}

/**
 * KOŞULLU güncelleme. `expectedVersion` verilirse yalnız o sürümde uygular.
 *
 * Atomik adımlar (tek transaction):
 *   1) kaydı oku
 *   2) silinmiş mi / sürüm uyuşuyor mu kontrol
 *   3) önceki gövdeyi record_versions'a yaz
 *   4) version = version + 1 ile koşullu UPDATE
 *   5) 0 satır etkilendiyse → rollback, conflict
 */
export async function updateRecord(
  d: SqlDriver,
  id: string,
  patch: RecordPatch,
  expectedVersion: number | null,
  source = 'manual',
  now = Date.now()
): Promise<UpdateResult> {
  return d.tx(async (t) => {
    const row = await t.one('SELECT * FROM records WHERE id = ?', [id]);
    if (!row) return { ok: false, reason: 'not_found' } as UpdateResult;
    const rec = toRecord(row);
    if (rec.deletedAt != null) {
      return { ok: false, reason: 'deleted', current: rec } as UpdateResult;
    }
    if (expectedVersion != null && rec.version !== expectedVersion) {
      return { ok: false, reason: 'conflict', current: rec } as UpdateResult;
    }

    const changes = diffRecord(rec, patch);
    if (changes.length === 0) {
      return { ok: true, record: rec } as UpdateResult;
    }

    // 3) Önceki gövde snapshot
    await t.run(
      `INSERT OR REPLACE INTO record_versions (recordId, version, snapshot, at, source)
       VALUES (?,?,?,?,?)`,
      [rec.id, rec.version, JSON.stringify(rec), now, source]
    );

    const nextTitle = patch.title !== undefined ? patch.title : rec.title;
    const nextBody = patch.body !== undefined ? patch.body : rec.body;
    const nextMeta = patch.meta !== undefined ? patch.meta : rec.meta;
    const nextArchived =
      patch.archived !== undefined ? (patch.archived ? 1 : 0) : rec.archived ? 1 : 0;
    const nextTaskStatus = rec.type === 'task' ? patch.taskStatus ?? rec.taskStatus ?? 'open' : null;

    // 4) Koşullu yazma — WHERE version = ? ile yarışı kaybederiz, ezmeyiz
    const res = await t.run(
      `UPDATE records
         SET title = ?, body = ?, meta = ?, archived = ?, taskStatus = ?, version = version + 1, updatedAt = ?
       WHERE id = ? AND version = ? AND deletedAt IS NULL`,
      [nextTitle, nextBody, nextMeta, nextArchived, nextTaskStatus, now, rec.id, rec.version]
    );

    if (res.changes !== 1) {
      // 5) Biri araya girdi → transaction'ı iptal etmek için throw KULLANMIYORUZ
      //    (tx sarmalayıcısı hata bekler); snapshot yazmıştık, geri alınmalı.
      throw new ConflictSignal(rec.id);
    }

    const updated = await t.one('SELECT * FROM records WHERE id = ?', [id]);
    return { ok: true, record: toRecord(updated) } as UpdateResult;
  }).catch(async (e) => {
    if (e instanceof ConflictSignal) {
      const cur = await getRecord(d, id);
      return { ok: false, reason: 'conflict', current: cur ?? undefined } as UpdateResult;
    }
    throw e;
  });
}

/** tx içinde çakışma olduğunda rollback tetiklemek için iç sinyal. */
class ConflictSignal extends Error {
  constructor(public recordId: string) {
    super('conflict');
    this.name = 'ConflictSignal';
  }
}

export interface RestoreResult {
  ok: boolean;
  reason?: 'not_found' | 'version_not_found' | 'conflict' | 'deleted';
  record?: YankiRecord;
  current?: YankiRecord;
}

/**
 * Kaydı belirli bir sürüme döndürür — YENİ sürüm olarak.
 *
 * `expectedVersion` verilirse yalnız kayıt hâlâ o sürümdeyse uygular:
 * kullanıcı geri almadan sonra değişiklik yaptıysa sessizce ezilmez.
 */
export async function restoreVersion(
  d: SqlDriver,
  recordId: string,
  targetVersion: number,
  expectedVersion: number | null = null,
  now = Date.now()
): Promise<RestoreResult> {
  const snapRow = await d.one<{ snapshot: string }>(
    'SELECT snapshot FROM record_versions WHERE recordId = ? AND version = ?',
    [recordId, targetVersion]
  );
  if (!snapRow) {
    const exists = await d.one('SELECT id FROM records WHERE id = ?', [recordId]);
    return { ok: false, reason: exists ? 'version_not_found' : 'not_found' };
  }

  let old: any;
  try {
    old = JSON.parse(String(snapRow.snapshot));
  } catch {
    return { ok: false, reason: 'version_not_found' };
  }

  const res = await updateRecord(
    d,
    recordId,
    {
      title: String(old.title ?? ''),
      body: String(old.body ?? ''),
      meta: old.meta == null ? null : String(old.meta),
      archived: old.archived === true,
      ...(old.type === 'task' ? { taskStatus: old.taskStatus === 'done' ? 'done' as const : 'open' as const } : {}),
    },
    expectedVersion,
    `restore:v${targetVersion}`,
    now
  );

  if (!res.ok) return { ok: false, reason: res.reason as any, current: res.current };
  return { ok: true, record: res.record };
}

/** Bir kaydın sürüm geçmişi (en yeniden eskiye). */
export async function listVersions(
  d: SqlDriver,
  recordId: string,
  limit = 20
): Promise<RecordVersion[]> {
  const rows = await d.all(
    `SELECT * FROM record_versions WHERE recordId = ? ORDER BY version DESC LIMIT ?`,
    [recordId, Math.max(1, Math.min(limit, 100))]
  );
  return rows.map((r: any) => ({
    recordId: String(r.recordId),
    version: Number(r.version),
    snapshot: String(r.snapshot),
    at: Number(r.at),
    source: String(r.source),
  }));
}

/** Yumuşak silme. Geri alınabilir (deletedAt temizlenerek). */
export async function softDeleteRecord(
  d: SqlDriver,
  id: string,
  expectedVersion: number | null = null,
  now = Date.now()
): Promise<{ ok: boolean; reason?: string }> {
  const res = await d.tx(async (t) => {
    const row = await t.one('SELECT * FROM records WHERE id = ?', [id]);
    if (!row) return { ok: false, reason: 'not_found' };
    const rec = toRecord(row);
    if (rec.deletedAt != null) return { ok: false, reason: 'already_deleted' };
    if (expectedVersion != null && rec.version !== expectedVersion) {
      return { ok: false, reason: 'conflict' };
    }
    await t.run(
      `INSERT OR REPLACE INTO record_versions (recordId, version, snapshot, at, source)
       VALUES (?,?,?,?,?)`,
      [rec.id, rec.version, JSON.stringify(rec), now, 'delete']
    );
    const upd = await t.run(
      `UPDATE records SET deletedAt = ?, version = version + 1, updatedAt = ?
       WHERE id = ? AND version = ?`,
      [now, now, rec.id, rec.version]
    );
    return upd.changes === 1 ? { ok: true } : { ok: false, reason: 'conflict' };
  });
  return res;
}

/** Soft-deleted record restore. This is a new version and preserves the deleted snapshot. */
export async function restoreDeletedRecord(
  d: SqlDriver,
  id: string,
  expectedVersion: number,
  source = 'manual',
  now = Date.now()
): Promise<{ ok: boolean; reason?: 'not_found' | 'not_deleted' | 'conflict'; record?: YankiRecord }> {
  return d.tx(async (t) => {
    const row = await t.one('SELECT * FROM records WHERE id = ?', [id]);
    if (!row) return { ok: false, reason: 'not_found' as const };
    const rec = toRecord(row);
    if (rec.deletedAt == null) return { ok: false, reason: 'not_deleted' as const };
    if (rec.version !== expectedVersion) return { ok: false, reason: 'conflict' as const };
    await t.run(
      `INSERT OR REPLACE INTO record_versions (recordId, version, snapshot, at, source)
       VALUES (?,?,?,?,?)`,
      [rec.id, rec.version, JSON.stringify(rec), now, `${source}:undelete`]
    );
    const result = await t.run(
      `UPDATE records SET deletedAt = NULL, version = version + 1, updatedAt = ?
       WHERE id = ? AND version = ? AND deletedAt IS NOT NULL`,
      [now, rec.id, rec.version]
    );
    if (result.changes !== 1) return { ok: false, reason: 'conflict' as const };
    const updated = await t.one('SELECT * FROM records WHERE id = ?', [id]);
    return { ok: true, record: toRecord(updated) };
  });
}
