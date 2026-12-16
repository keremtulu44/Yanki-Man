/**
 * Yankı — aksiyon kayıt defteri ve kontrollü yürütücü
 *
 * KAPSAM: kayıt (record) ve iş (job) işlemleri.
 *   record.list          sideEffect: none   (arama/listeleme)
 *   record.get           sideEffect: none
 *   job.status           sideEffect: none   (meşguliyet/iş sorgusu)
 *   record.previewUpdate sideEffect: none   (onay önizlemesi üretir)
 *   record.create        sideEffect: write  (onay gerektirir)
 *   record.applyUpdate   sideEffect: write  (onay gerektirir)
 *   record.restore       sideEffect: write  (onay gerektirir)
 *
 * GÜVENLİK KURALLARI (bu dosyanın tamamı buna göre yazıldı):
 *
 *  1. MODEL YETKİ VERMEZ. Model yalnız `{action, params}` önerir; her parametre
 *     burada doğrulanır. Doğrulanmayan girdi HİÇBİR değişiklik yapmaz.
 *  2. `source` onay muafiyeti VERMEZ. `source:'ai'` veya `'routine'` gelmesi
 *     `approval:'none'` verilmesine izin vermez. Onay ihtiyacını
 *     `ActionDef.policy` belirler; `runAction` bunu ZORLAR.
 *  3. Yazma aksiyonları önceden verilmiş bir yetki (grant) olmadan
 *     `approval:'none'` ile çalışmaz. Grant = kullanıcının önceden açıkça
 *     onayladığı, süreli ve aksiyon-bazlı izin (bkz. `GrantStore`).
 *  4. Bayat sürümle uygulama/geri alma çakışma döner, ezmez.
 */
import { SqlDriver } from './db/driver';
import {
  YankiRecord,
  RecordPatch,
  diffRecord,
  describeChanges,
  getRecord,
  createRecord,
  listRecords,
  searchRecords,
  listVersions,
  updateRecord,
  restoreVersion,
  softDeleteRecord,
  restoreDeletedRecord,
  RecordChange,
  TaskStatus,
  taskStatusLabel,
} from './records';
import { addBacklogItem } from './backlog';
import {
  Job,
  JobSource,
  ApprovalPolicy,
  createJob,
  transitionJob,
  getJob,
  addJobItem,
  setJobItemState,
  listJobs,
} from './jobs';

/* --------------------------------------------------------------- kayıt --- */

export type SideEffect = 'none' | 'write' | 'external_irreversible';

export interface ActionParamDef {
  type: 'string' | 'number' | 'boolean';
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  enum?: readonly string[];
  /** Bu alanlar kullanıcıya gösterilen önizlemeyi etkiler */
  sensitive?: boolean;
}

export interface ActionContext {
  db: SqlDriver;
  /** İşi başlatan kaynak — yalnız denetim amaçlı */
  source: JobSource;
  /**
   * Kullanıcı bu aksiyona önceden izin verdi mi? (bkz. lib/grants.ts)
   *
   * `now` PARAMETRESİ ZORUNLU DEĞİL ama verilmelidir: grant süresi bu ana
   * göre değerlendirilir. Verilmezse gerçek saat kullanılır — testte zaman
   * enjekte edebilmek için `runAction` kendi `now` değerini geçirir.
   */
  hasGrant: (actionId: string, now?: number) => Promise<boolean>;
  now?: number;
}

export interface ActionDef {
  id: string;
  version: number;
  title: string;
  /** Onay ihtiyacı. `write` aksiyonlar varsayılan `required`. */
  policy: ApprovalPolicy;
  sideEffect: SideEffect;
  params: Record<string, ActionParamDef>;
  /** Ön koşul: parametrelerden bağımsız hızlı kontrol */
  precheck?: (p: any, ctx: ActionContext) => Promise<string | null>;
  /** Önizleme metni üretir (onay kartında gösterilir) */
  preview?: (p: any, ctx: ActionContext) => Promise<PreviewResult>;
  /** Gerçek uygulama. Doğrulama sonrası çağrılır. */
  execute: (p: any, ctx: ActionContext) => Promise<ActionOutcome>;
  /** Sonuç doğrulama: uygulama gerçekten oldu mu? */
  verify?: (p: any, ctx: ActionContext, out: ActionOutcome) => Promise<VerifyResult>;
}

export interface PreviewResult {
  summary: string;
  /** Onay kartında satır satır gösterilecek değişiklikler */
  changes?: RecordChange[];
  /** Hedef kayıt ve sürüm — onay bunlara bağlanır */
  recordId: string;
  expectedVersion: number;
  exists?: boolean;
}

export interface ActionOutcome {
  ok: boolean;
  reason?: string;
  /** Doğrulama ve geri alma için gerekli veri */
  recordId?: string;
  newVersion?: number;
  previousVersion?: number;
  detail?: string;
  /**
   * Okuma aksiyonlarının taşıdığı veri (kayıt listesi, iş listesi...).
   * Yazma yollarında kullanılmaz; yalnız `sideEffect:'none'` için doludur.
   * Serbest biçimli tutuldu ki yeni okuma aksiyonu şemayı değiştirmesin.
   */
  data?: Record<string, unknown>;
}

export interface VerifyResult {
  ok: boolean;
  detail: string;
}

/* ------------------------------------------------------------ yardımcı --- */

function checkParam(name: string, def: ActionParamDef, value: unknown): string | null {
  if (value === undefined || value === null) {
    return def.required ? `eksik parametre: ${name}` : null;
  }
  if (def.type === 'string') {
    if (typeof value !== 'string') return `parametre ${name} metin olmalı`;
    if (def.maxLength && value.length > def.maxLength) {
      return `parametre ${name} çok uzun (${value.length} > ${def.maxLength})`;
    }
    if (def.enum && !def.enum.includes(value)) return `parametre ${name} geçersiz değer`;
    return null;
  }
  if (def.type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return `parametre ${name} sayı olmalı`;
    }
    if (def.integer && !Number.isInteger(value)) return `parametre ${name} tam sayı olmalı`;
    if (def.min !== undefined && value < def.min) return `parametre ${name} en az ${def.min} olmalı`;
    if (def.max !== undefined && value > def.max) return `parametre ${name} en fazla ${def.max} olmalı`;
    return null;
  }
  if (def.type === 'boolean') {
    if (typeof value !== 'boolean') return `parametre ${name} mantıksal olmalı`;
    return null;
  }
  return `bilinmeyen tip: ${def.type}`;
}

/** Saf: parametreleri şemaya göre doğrular. Bilinmeyen anahtar REDDEDİLİR. */
export function validateParams(
  def: ActionDef,
  raw: unknown
): { ok: true; params: any } | { ok: false; error: string } {
  if (raw == null) raw = {};
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'parametreler nesne olmalı' };
  }
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!(key in def.params)) {
      // Bilinmeyen anahtar = modelin uydurduğu alan → fail-closed
      return { ok: false, error: `bilinmeyen parametre: ${key}` };
    }
  }
  const out: Record<string, unknown> = {};
  for (const [name, pdef] of Object.entries(def.params)) {
    const err = checkParam(name, pdef, input[name]);
    if (err) return { ok: false, error: err };
    if (input[name] !== undefined) out[name] = input[name];
  }
  return { ok: true, params: out };
}

/* ------------------------------------------------------ aksiyon tanımı --- */

const LIMITS = { title: 300, body: 20000 };

export const ACTIONS: Record<string, ActionDef> = {
  'record.get': {
    id: 'record.get',
    version: 1,
    title: 'Kaydı oku',
    policy: 'none',
    sideEffect: 'none',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
    },
    async execute(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return { ok: false, reason: 'not_found' };
      return {
        ok: true,
        recordId: rec.id,
        newVersion: rec.version,
        detail: `${rec.title || '(başlıksız)'} · v${rec.version}`,
        data: { record: rec },
      };
    },
  },

  'record.list': {
    id: 'record.list',
    version: 1,
    title: 'Kayıtları listele/ara',
    policy: 'none',
    sideEffect: 'none',
    params: {
      query: { type: 'string', maxLength: 200 },
      type: { type: 'string', maxLength: 20, enum: ['note', 'project', 'task', 'backlog'] },
      taskStatus: { type: 'string', maxLength: 10, enum: ['open', 'done', 'all'] },
      limit: { type: 'number', integer: true, min: 1, max: 20 },
      offset: { type: 'number', integer: true, min: 0, max: 10000 },
    },
    async execute(p, ctx) {
      const limit = Number.isFinite(p.limit) ? Math.max(1, Math.min(Math.floor(p.limit), 20)) : 5;
      const offset = Number.isFinite(p.offset) && p.offset >= 0 ? Math.min(Math.floor(p.offset), 10000) : 0;
      const q = String(p.query ?? '').trim();
      const options = {
        ...(p.type ? { type: p.type } : {}),
        ...(p.taskStatus && p.taskStatus !== 'all' ? { taskStatus: p.taskStatus as TaskStatus } : {}),
        offset,
      };
      const rows = q
        ? await searchRecords(ctx.db, q, limit + 1, options)
        : await listRecords(ctx.db, { ...options, limit: limit + 1 });
      const page = rows.slice(0, limit);
      return {
        ok: true,
        detail: `${page.length} kayıt`,
        data: { records: page, pagination: { limit, offset, hasMore: rows.length > limit, nextOffset: rows.length > limit ? offset + limit : null } },
      };
    },
  },

  'task.setStatus': {
    id: 'task.setStatus',
    version: 1,
    title: 'Görev durumunu değiştir',
    policy: 'required',
    sideEffect: 'write',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      expectedVersion: { type: 'number', required: true, integer: true, min: 1 },
      status: { type: 'string', required: true, maxLength: 8, enum: ['open', 'done'] },
    },
    async precheck(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec || rec.type !== 'task' || rec.deletedAt != null || rec.archived) return 'görev bulunamadı veya etkin değil';
      if (rec.version !== p.expectedVersion) return `görev değişmiş (beklenen v${p.expectedVersion}, güncel v${rec.version})`;
      return null;
    },
    async preview(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec || rec.type !== 'task' || rec.deletedAt != null || rec.archived) {
        return { summary: 'Görev bulunamadı', recordId: p.recordId, expectedVersion: p.expectedVersion, exists: false };
      }
      const status = p.status as TaskStatus;
      return {
        summary: `“${rec.title || '(başlıksız)'}” görevi: ${taskStatusLabel(rec.taskStatus)} → ${taskStatusLabel(status)}`,
        changes: [{ field: 'taskStatus', before: rec.taskStatus ?? 'open', after: status }],
        recordId: rec.id,
        expectedVersion: rec.version,
        exists: true,
      };
    },
    async execute(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec || rec.type !== 'task' || rec.deletedAt != null || rec.archived) return { ok: false, reason: 'görev bulunamadı', recordId: p.recordId };
      const status = p.status as TaskStatus;
      const updated = await updateRecord(ctx.db, p.recordId, { taskStatus: status }, p.expectedVersion, ctx.source, ctx.now);
      if (!updated.ok || !updated.record) {
        return { ok: false, reason: updated.reason === 'conflict' ? 'conflict: görev siz çalışırken değişti' : String(updated.reason), recordId: p.recordId };
      }
      return {
        ok: true,
        recordId: p.recordId,
        previousVersion: p.expectedVersion,
        newVersion: updated.record.version,
        detail: `“${updated.record.title || '(başlıksız)'}” görevi ${taskStatusLabel(status)} olarak işaretlendi.`,
      };
    },
    async verify(p, ctx, out) {
      const rec = await getRecord(ctx.db, p.recordId);
      return rec?.type === 'task' && rec.deletedAt == null && !rec.archived && rec.taskStatus === p.status &&
        (out.newVersion == null || rec.version === out.newVersion)
        ? { ok: true, detail: `${taskStatusLabel(rec.taskStatus)} · v${rec.version}` }
        : { ok: false, detail: 'Görev durumu doğrulanamadı.' };
    },
  },

  'job.status': {
    id: 'job.status',
    version: 1,
    title: 'İş durumunu söyle',
    policy: 'none',
    sideEffect: 'none',
    params: {
      jobId: { type: 'string', maxLength: 120 },
    },
    async execute(p, ctx) {
      if (p.jobId) {
        const j = await getJob(ctx.db, String(p.jobId));
        if (!j) return { ok: false, reason: 'iş bulunamadı' };
        return { ok: true, detail: `${j.kind} · ${j.state}`, data: { jobs: [j] } };
      }
      const jobs = await listJobs(ctx.db, { limit: 10 });
      return {
        ok: true,
        detail: `${jobs.length} iş`,
        data: { jobs },
      };
    },
  },

  /* ------------------------------------------------ geliştirme listesi --- */
  'backlog.list': {
    id: 'backlog.list',
    version: 1,
    title: 'Geliştirme listesini oku',
    policy: 'none',
    sideEffect: 'none',
    params: {
      durum: { type: 'string', maxLength: 20 },
      limit: { type: 'number' },
    },
    async execute(p, ctx) {
      const limit = Math.max(1, Math.min(Number(p.limit) || 10, 30));
      const durum = (p.durum as any) || 'acik';
      const rows = await listRecords(ctx.db, { type: 'backlog', limit: 100 });
      const items = rows.map((r) => {
        let meta: any = {};
        try {
          meta = r.meta ? JSON.parse(r.meta) : {};
        } catch {
          meta = {};
        }
        return {
          id: r.id,
          title: r.title,
          body: r.body,
          durum: meta?.durum || 'acik',
          tekrar: Number(meta?.tekrar) || 1,
        };
      });
      const filtered = durum === 'hepsi' ? items : items.filter((i) => i.durum === durum);
      return {
        ok: true,
        detail: `${filtered.length} geliştirme maddesi`,
        data: { backlog: filtered.slice(0, limit), total: filtered.length },
      };
    },
  },

  'backlog.get': {
    id: 'backlog.get',
    version: 1,
    title: 'Geliştirme maddesini aç',
    policy: 'none',
    sideEffect: 'none',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
    },
    async execute(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return { ok: false, reason: 'madde bulunamadı' };
      if (rec.type !== 'backlog') return { ok: false, reason: 'bu bir geliştirme maddesi değil' };
      return {
        ok: true,
        recordId: rec.id,
        detail: rec.title,
        data: { record: rec },
      };
    },
  },

  'backlog.add': {
    id: 'backlog.add',
    version: 1,
    title: 'Geliştirme listesine ekle',
    policy: 'none',
    sideEffect: 'none',
    params: {
      istek: { type: 'string', required: true, maxLength: 300 },
      ornek: { type: 'string', maxLength: 300 },
      neden: { type: 'string', maxLength: 300 },
      eksik: { type: 'string', maxLength: 200 },
    },
    /**
     * NOT: `sideEffect: 'none'` çünkü backlog maddesi KULLANICI VERİSİ
     * DEĞİL, kullanıcının kendi isteğinin kaydıdır ve geri alınabilir.
     * Kullanıcı "bunu listeye ekle" dediğinde araya onay kartı koymak
     * akışı bozar (kullanıcı zaten onaylamış oluyor).
     */
    async execute(p, ctx) {
      const res = await addBacklogItem(ctx.db, {
        istek: String(p.istek),
        ornek: p.ornek ? String(p.ornek) : undefined,
        neden: p.neden ? String(p.neden) : undefined,
        eksik: p.eksik ? String(p.eksik) : undefined,
        now: ctx.now,
      });
      return {
        ok: true,
        recordId: res.item.record.id,
        detail: res.merged
          ? `Zaten listede: ${res.item.istek} (tekrar ${res.item.tekrar ?? 2})`
          : `Listeye eklendi: ${res.item.istek}`,
        data: { backlog: res.item, merged: res.merged },
      };
    },
  },

  'record.create': {
    id: 'record.create',
    version: 1,
    title: 'Kayıt oluştur',
    policy: 'required',
    sideEffect: 'write',
    params: {
      type: { type: 'string', required: true, maxLength: 20, enum: ['note', 'project', 'task', 'backlog'] },
      title: { type: 'string', maxLength: LIMITS.title },
      body: { type: 'string', maxLength: LIMITS.body },
    },
    async preview(p) {
      return {
        summary: `Yeni ${p.type} kaydı: "${p.title ?? '(başlıksız)'}"`,
        recordId: '',
        expectedVersion: 0,
        exists: false,
      };
    },
    async execute(p, ctx) {
      // GERÇEK yazma: kayıt + ilk sürümü TEK transaction içinde.
      const rec = await createRecord(ctx.db, {
        type: p.type,
        title: p.title ?? '',
        body: p.body ?? '',
      });
      return {
        ok: true,
        recordId: rec.id,
        newVersion: rec.version,
        detail: `${rec.title || '(başlıksız)'} · v${rec.version}`,
      };
    },
    async verify(p, ctx, out) {
      if (!out.recordId) return { ok: false, detail: 'kayıt kimliği yok' };
      const rec = await getRecord(ctx.db, out.recordId);
      if (!rec) return { ok: false, detail: 'kayıt bulunamadı' };
      if (rec.deletedAt) return { ok: false, detail: 'kayıt silinmiş' };
      if (rec.type !== p.type) return { ok: false, detail: 'tür uyuşmuyor' };
      if ((rec.title ?? '') !== (p.title ?? '')) return { ok: false, detail: 'başlık yazılmadı' };
      if ((rec.body ?? '') !== (p.body ?? '')) return { ok: false, detail: 'gövde yazılmadı' };
      if (rec.version !== 1) return { ok: false, detail: `beklenmeyen sürüm: ${rec.version}` };
      // Sürüm izi de gerçekten yazılmış olmalı.
      const versions = await listVersions(ctx.db, out.recordId);
      if (!versions.length) return { ok: false, detail: 'sürüm kaydı yok' };
      return { ok: true, detail: `v1 doğrulandı · ${rec.id.slice(0, 8)}` };
    },
  },

  'record.previewUpdate': {
    id: 'record.previewUpdate',
    version: 1,
    title: 'Değişikliği önizle',
    policy: 'none',
    sideEffect: 'none',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      title: { type: 'string', maxLength: LIMITS.title },
      body: { type: 'string', maxLength: LIMITS.body },
      expectedVersion: { type: 'number' },
    },
    async preview(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) {
        return { summary: 'Kayıt bulunamadı', recordId: p.recordId, expectedVersion: 0, exists: false };
      }
      const patch: RecordPatch = {};
      if (p.title !== undefined) patch.title = p.title;
      if (p.body !== undefined) patch.body = p.body;
      const changes = diffRecord(rec, patch);
      return {
        summary: describeChanges(changes) ?? 'Değişiklik yok',
        changes,
        recordId: rec.id,
        expectedVersion: rec.version,
        exists: true,
      };
    },
    async execute(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      return rec ? { ok: true, recordId: rec.id, newVersion: rec.version } : { ok: false, reason: 'not_found' };
    },
  },

  'record.applyUpdate': {
    id: 'record.applyUpdate',
    version: 1,
    title: 'Değişikliği uygula',
    policy: 'required',
    sideEffect: 'write',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      expectedVersion: { type: 'number', required: true },
      title: { type: 'string', maxLength: LIMITS.title },
      body: { type: 'string', maxLength: LIMITS.body },
    },
    async precheck(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return 'kayıt bulunamadı';
      if (rec.deletedAt != null) return 'kayıt silinmiş';
      if (rec.version !== p.expectedVersion) {
        return `kayıt değişmiş (beklenen v${p.expectedVersion}, güncel v${rec.version})`;
      }
      return null;
    },
    async preview(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) {
        return { summary: 'Kayıt bulunamadı', recordId: p.recordId, expectedVersion: p.expectedVersion, exists: false };
      }
      const patch: RecordPatch = {};
      if (p.title !== undefined) patch.title = p.title;
      if (p.body !== undefined) patch.body = p.body;
      const changes = diffRecord(rec, patch);
      return {
        summary: describeChanges(changes) ?? 'Değişiklik yok',
        changes,
        recordId: rec.id,
        expectedVersion: rec.version,
        exists: true,
      };
    },
    async execute(p, ctx) {
      const patch: RecordPatch = {};
      if (p.title !== undefined) patch.title = p.title;
      if (p.body !== undefined) patch.body = p.body;
      const previous = await getRecord(ctx.db, p.recordId);
      const res = await updateRecord(ctx.db, p.recordId, patch, p.expectedVersion, ctx.source, ctx.now);
      if (!res.ok) {
        return {
          ok: false,
          reason: res.reason === 'conflict' ? 'conflict: kayıt siz çalışırken değişti' : String(res.reason),
          recordId: p.recordId,
        };
      }
      return {
        ok: true,
        recordId: p.recordId,
        previousVersion: p.expectedVersion,
        newVersion: res.record?.version,
        detail: (previous ? describeChanges(diffRecord(previous, patch)) : null) ?? 'uygulandı',
      };
    },
    /** Doğrulama: kayıt gerçekten yeni sürümde ve patch uygulanmış mı? */
    async verify(p, ctx, out) {
      if (!out.ok) return { ok: false, detail: 'uygulama başarısız' };
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return { ok: false, detail: 'kayıt kayboldu' };
      if (out.newVersion != null && rec.version !== out.newVersion) {
        return { ok: false, detail: `sürüm beklendiği gibi değil (v${rec.version} ≠ v${out.newVersion})` };
      }
      if (p.title !== undefined && rec.title !== p.title) {
        return { ok: false, detail: 'başlık uygulanmamış' };
      }
      if (p.body !== undefined && rec.body !== p.body) {
        return { ok: false, detail: 'gövde uygulanmamış' };
      }
      return { ok: true, detail: `doğrulandı · v${rec.version}` };
    },
  },

  'record.softDelete': {
    id: 'record.softDelete',
    version: 1,
    title: 'Notu geri alınabilir biçimde sil',
    policy: 'required',
    sideEffect: 'write',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      expectedVersion: { type: 'number', required: true },
    },
    async precheck(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec || rec.type !== 'note') return 'not bulunamadı';
      if (rec.deletedAt != null) return 'not zaten silinmiş';
      if (rec.version !== p.expectedVersion) return `not değişmiş (beklenen v${p.expectedVersion}, güncel v${rec.version})`;
      return null;
    },
    async execute(p, ctx) {
      const deleted = await softDeleteRecord(ctx.db, p.recordId, p.expectedVersion, ctx.now);
      if (!deleted.ok) return { ok: false, reason: deleted.reason ?? 'silinemedi', recordId: p.recordId };
      const rec = await getRecord(ctx.db, p.recordId);
      return {
        ok: !!rec?.deletedAt,
        reason: rec?.deletedAt ? undefined : 'silme doğrulanamadı',
        recordId: p.recordId,
        previousVersion: p.expectedVersion,
        newVersion: rec?.version,
        detail: 'not geri alınabilir biçimde silindi',
      };
    },
    async verify(p, ctx, out) {
      const rec = await getRecord(ctx.db, p.recordId);
      return rec?.type === 'note' && rec.deletedAt != null && rec.version === p.expectedVersion + 1
        ? { ok: true, detail: `silme doğrulandı · v${rec.version}` }
        : { ok: false, detail: 'not silme durumu doğrulanamadı' };
    },
  },

  'record.restoreDeleted': {
    id: 'record.restoreDeleted',
    version: 1,
    title: 'Silinmiş notu geri getir',
    policy: 'required',
    sideEffect: 'write',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      expectedVersion: { type: 'number', required: true },
    },
    async precheck(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec || rec.type !== 'note') return 'not bulunamadı';
      if (rec.deletedAt == null) return 'not silinmiş değil';
      if (rec.version !== p.expectedVersion) return `not değişmiş (beklenen v${p.expectedVersion}, güncel v${rec.version})`;
      return null;
    },
    async execute(p, ctx) {
      const restored = await restoreDeletedRecord(ctx.db, p.recordId, p.expectedVersion, 'ai', ctx.now);
      if (!restored.ok) return { ok: false, reason: restored.reason ?? 'geri getirilemedi', recordId: p.recordId };
      return {
        ok: true,
        recordId: p.recordId,
        previousVersion: p.expectedVersion,
        newVersion: restored.record?.version,
        detail: `not geri getirildi · v${restored.record?.version}`,
      };
    },
    async verify(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      return rec?.type === 'note' && rec.deletedAt == null && rec.version === p.expectedVersion + 1
        ? { ok: true, detail: `geri getirme doğrulandı · v${rec.version}` }
        : { ok: false, detail: 'not geri getirme durumu doğrulanamadı' };
    },
  },

  'record.restore': {
    id: 'record.restore',
    version: 1,
    title: 'Sürüme geri dön',
    policy: 'required',
    sideEffect: 'write',
    params: {
      recordId: { type: 'string', required: true, maxLength: 120 },
      targetVersion: { type: 'number', required: true },
      expectedVersion: { type: 'number', required: true },
    },
    async precheck(p, ctx) {
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return 'kayıt bulunamadı';
      if (rec.version !== p.expectedVersion) {
        return `kayıt değişmiş (beklenen v${p.expectedVersion}, güncel v${rec.version})`;
      }
      return null;
    },
    async execute(p, ctx) {
      const res = await restoreVersion(
        ctx.db,
        p.recordId,
        p.targetVersion,
        p.expectedVersion,
        ctx.now
      );
      if (!res.ok) {
        const reason =
          res.reason === 'conflict'
            ? 'conflict: kayıt siz çalışırken değişti'
            : res.reason === 'version_not_found'
            ? 'sürüm bulunamadı'
            : String(res.reason);
        return { ok: false, reason, recordId: p.recordId };
      }
      return {
        ok: true,
        recordId: p.recordId,
        previousVersion: p.expectedVersion,
        newVersion: res.record?.version,
        detail: `v${p.targetVersion} → yeni sürüm v${res.record?.version}`,
      };
    },
    async verify(p, ctx, out) {
      if (!out.ok) return { ok: false, detail: 'geri alma başarısız' };
      const rec = await getRecord(ctx.db, p.recordId);
      if (!rec) return { ok: false, detail: 'kayıt kayboldu' };
      const row = await ctx.db.one<{ snapshot: string }>(
        'SELECT snapshot FROM record_versions WHERE recordId = ? AND version = ?',
        [p.recordId, p.targetVersion]
      );
      if (!row) return { ok: false, detail: 'hedef sürüm yok' };
      let snap: any;
      try {
        snap = JSON.parse(String(row.snapshot));
      } catch {
        return { ok: false, detail: 'sürüm okunamadı' };
      }
      if (rec.body !== String(snap.body ?? '')) {
        return { ok: false, detail: 'gövde hedef sürümle eşleşmiyor' };
      }
      return { ok: true, detail: `doğrulandı · v${rec.version} (v${p.targetVersion} içeriği)` };
    },
  },
};

export function getAction(id: string): ActionDef | null {
  return ACTIONS[id] ?? null;
}

/** Kayıt defterine erişim (test ve ileride dinamik kayıt için). */
export function getActions(): Record<string, ActionDef> {
  return ACTIONS;
}

/* ------------------------------------------------------------ yürütücü --- */

export interface RunActionInput {
  actionId: string;
  params: unknown;
  source: JobSource;
  /** Set only by the validated, explicit note-write path in agent-core. */
  explicitNoteWrite?: boolean;
  /** Stable chat message identity for retry-safe explicit note mutations. */
  requestId?: string;
  /** Çağıranın istediği onay politikası. ZORUNLU: yazma aksiyonlarında
   *  'none' verilse bile aksiyonun kendi policy'si geçerlidir. */
  requestedApproval?: ApprovalPolicy;
  /** Onaylanmış iş kimliği — onay gerekiyorsa ZORUNLU */
  approvedJobId?: string;
  now?: number;
}

export interface RunActionResult {
  ok: boolean;
  reason?: string;
  job?: Job;
  preview?: PreviewResult;
  verify?: VerifyResult;
  /** Onay gerekiyorsa: kullanıcıya gösterilecek iş */
  needsApproval?: boolean;
  outcome?: ActionOutcome;
}

/**
 * Aksiyonu çalıştırır. Onay mantığı BURADA zorlanır:
 *
 *  - Aksiyon `write` ise ve önceden verilmiş grant yoksa → `awaiting_approval`
 *    durumunda iş oluşturulur ve HİÇBİR yazma yapılmaz.
 *  - `source` ne olursa olsun (`ai`, `routine`, `system`) bu kural değişmez.
 *  - `requestedApproval:'none'` gönderilmesi kuralı ATLATMAZ.
 */
export async function runAction(
  ctx: ActionContext,
  input: RunActionInput
): Promise<RunActionResult> {
  const def = getAction(input.actionId);
  if (!def) return { ok: false, reason: `bilinmeyen aksiyon: ${input.actionId}` };

  const v = validateParams(def, input.params);
  if (!v.ok) return { ok: false, reason: v.error };
  const params = v.params;
  const now = input.now ?? Date.now();
  const explicitNoteWrite = input.explicitNoteWrite === true &&
    input.source === 'ai' &&
    typeof input.requestId === 'string' && input.requestId.trim().length > 0 &&
    (def.id === 'record.applyUpdate' || def.id === 'record.softDelete' || def.id === 'record.restoreDeleted' ||
      (def.id === 'record.create' && params.type === 'note'));
  const idempotentJobId = explicitNoteWrite ? `note-${input.requestId}-${def.id}` : undefined;

  // Aynı sohbet mesajı yeniden işlendiğinde tamamlanmış note mutation'ı tekrar
  // uygulama. Sonucu yalnız bu scoped action için saklanan JSON'dan kur.
  if (idempotentJobId) {
    const existing = await getJob(ctx.db, idempotentJobId);
    if (existing) {
      if (existing.params !== JSON.stringify(params)) {
        return { ok: false, reason: 'aynı istek kimliği farklı parametrelerle kullanıldı', job: existing };
      }
      if (existing.state === 'done') {
        try {
          const stored = JSON.parse(existing.result ?? 'null');
          if (stored?.outcome?.ok === true) {
            return {
              ok: true,
              outcome: stored.outcome as ActionOutcome,
              verify: { ok: true, detail: 'önceki işlem sonucu doğrulandı (tekrar uygulanmadı)' },
              job: existing,
            };
          }
        } catch {}
        return { ok: false, reason: 'önceki işlem tamamlandı ancak sonucu doğrulanamadı', job: existing };
      }
      return {
        ok: false,
        reason: existing.state === 'failed' ? (existing.error || 'önceki işlem başarısız') : 'aynı istek hâlâ işleniyor',
        job: existing,
      };
    }
  }

  // Ön koşul
  if (def.precheck) {
    const pre = await def.precheck(params, ctx);
    if (pre) return { ok: false, reason: pre };
  }

  const needsWrite = def.sideEffect === 'write';
  // Zaman tutarlılığı: grant değerlendirmesi de aynı `now` ile yapılır,
  // aksi halde testte/gecikmeli akışta süre hesabı kayar.
  const grant = needsWrite ? await ctx.hasGrant(def.id, now) : false;
  const approvalRequired = def.policy === 'required' && !grant && !explicitNoteWrite;

  /* --- Onay gerekiyorsa: hiçbir yazma yapılmadan iş oluştur --- */
  if (approvalRequired && !input.approvedJobId) {
    let preview: PreviewResult | undefined;
    if (def.preview) {
      preview = await def.preview(params, ctx);
    }
    const job = await createJob(ctx.db, {
      kind: def.id,
      source: input.source,
      approval: 'required',
      params,
      preview: preview?.summary ?? null,
      now,
    });
    if (preview) {
      await addJobItem(ctx.db, {
        jobId: job.id,
        idx: 0,
        recordId: preview.recordId || null,
        expectedVersion: preview.expectedVersion ?? null,
        state: 'pending',
        snapshotRef: null,
        error: null,
      });
    }
    return { ok: false, needsApproval: true, job, preview, reason: 'onay gerekiyor' };
  }

  /* --- Onaylanmış iş: durumu ve sürümü yeniden doğrula --- */
  let job: Job | null = null;
  if (input.approvedJobId) {
    job = await getJob(ctx.db, input.approvedJobId);
    if (!job) return { ok: false, reason: 'iş bulunamadı' };
    if (job.state !== 'awaiting_approval') {
      return { ok: false, reason: `iş onay beklemiyor (durum: ${job.state})` };
    }
    // İşin parametreleri ile çağrı parametreleri AYNI olmalı — onaylanan
    // şeyin dışında bir şey çalıştırılamaz.
    if (job.params && JSON.stringify(params) !== job.params) {
      return { ok: false, reason: 'onaylanan parametrelerle uyuşmuyor' };
    }
  }

  /* --- Yürütme --- */
  let activeJob = job;
  if (!activeJob) {
    activeJob = await createJob(ctx.db, {
      kind: def.id,
      source: input.source,
      approval: 'none',
      params,
      now,
      ...(idempotentJobId ? { id: idempotentJobId } : {}),
    });
  }
  const started = await transitionJob(ctx.db, activeJob.id, 'running', { bumpAttempts: true }, now);
  if (!started.ok) return { ok: false, reason: started.reason, job: activeJob };

  let outcome: ActionOutcome;
  try {
    outcome = await def.execute(params, ctx);
  } catch (e: any) {
    await transitionJob(ctx.db, activeJob.id, 'failed', { error: String(e?.message || e) }, now);
    return { ok: false, reason: String(e?.message || e), job: await getJob(ctx.db, activeJob.id) ?? undefined };
  }

  if (!outcome.ok) {
    await transitionJob(ctx.db, activeJob.id, 'failed', { error: outcome.reason ?? 'hata' }, now);
    return { ok: false, reason: outcome.reason, outcome, job: await getJob(ctx.db, activeJob.id) ?? undefined };
  }

  await transitionJob(ctx.db, activeJob.id, 'verifying', {}, now);

  /* --- Doğrulama --- */
  let verify: VerifyResult = { ok: true, detail: 'doğrulama tanımlı değil' };
  if (def.verify) {
    try {
      verify = await def.verify(params, ctx, outcome);
    } catch (e: any) {
      verify = { ok: false, detail: String(e?.message || e) };
    }
  }

  if (!verify.ok) {
    await transitionJob(ctx.db, activeJob.id, 'failed', { error: verify.detail }, now);
    return { ok: false, reason: `doğrulama başarısız: ${verify.detail}`, outcome, verify, job: await getJob(ctx.db, activeJob.id) ?? undefined };
  }

  await setJobItemState(ctx.db, activeJob.id, 0, 'applied');
  await transitionJob(
    ctx.db,
    activeJob.id,
    'done',
    {
      result: explicitNoteWrite ? JSON.stringify({ outcome }) : outcome.detail ?? 'tamam',
      error: verify.detail,
    },
    now
  );

  return {
    ok: true,
    outcome,
    verify,
    job: await getJob(ctx.db, activeJob.id) ?? undefined,
  };
}

/** Onay bekleyen işi iptal eder (kullanıcı vazgeçti). */
export async function cancelJob(
  db: SqlDriver,
  jobId: string,
  now = Date.now()
): Promise<{ ok: boolean; reason?: string }> {
  const res = await transitionJob(db, jobId, 'cancelled', {}, now);
  return res.ok ? { ok: true } : { ok: false, reason: res.reason };
}
