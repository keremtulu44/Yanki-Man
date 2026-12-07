/**
 * Yankı — kalıcı iş (job) durumu
 *
 * Amaç: kullanıcı onaylı AI işlemlerinin ve rutinlerin ORTAK durum makinesi.
 * İlk pakette yalnız kayıt işlemleri bu yolu kullanır; rutinler ikinci pakette
 * taşınacak. Ama şema ve durum makinesi bugünden doğru kurulur.
 *
 * Durum makinesi:
 *
 *   draft ──▶ awaiting_approval ──▶ running ──▶ verifying ──▶ done
 *     │              │                 │            │
 *     │              │                 │            └──▶ failed
 *     │              │                 └──▶ uncertain (süreç öldü)
 *     │              └──▶ cancelled
 *     └──▶ cancelled
 *
 *   done ──▶ rolled_back
 *   failed ──▶ rolled_back
 *   uncertain ──▶ done | rolled_back | failed   (kullanıcı uzlaştırır)
 *
 * KURALLAR:
 *  - `uncertain` GİZLENMEZ. Açılışta yarım kalan işler buraya düşer.
 *  - `uncertain` asla körlemesine tekrar edilmez; sadece görünür olur.
 *  - Onay, işin hedef sürümüne bağlıdır (bkz. lib/actions.ts).
 */
import { SqlDriver } from './db/driver';

export type JobState =
  | 'draft'
  | 'awaiting_approval'
  | 'running'
  | 'verifying'
  | 'done'
  | 'failed'
  | 'rolled_back'
  | 'uncertain'
  | 'cancelled';

/** Onay politikası — işin DEĞİL, çağrı bağlamının kararı. */
export type ApprovalPolicy = 'none' | 'required';

/**
 * Kaynak. ÖNEMLİ: `source` tek başına onay muafiyeti VERMEZ.
 * Onay kararı `action.policy` + `ApprovalPolicy` ile belirlenir; `source`
 * yalnız denetim (audit) içindir. `routine` kaynağı yazma işlemini onaysız
 * yapma hakkı vermez.
 */
export type JobSource = 'manual' | 'ai' | 'routine' | 'system';

export interface Job {
  id: string;
  kind: string;
  source: JobSource;
  state: JobState;
  approval: ApprovalPolicy;
  params: string | null;
  preview: string | null;
  result: string | null;
  error: string | null;
  attempts: number;
  createdAt: number;
  updatedAt: number;
}

export interface JobItem {
  jobId: string;
  idx: number;
  recordId: string | null;
  expectedVersion: number | null;
  state: 'pending' | 'applied' | 'failed' | 'rolled_back';
  snapshotRef: string | null;
  error: string | null;
}

/** İzinli geçişler. Buradaki olmayan her geçiş REDDEDİLİR. */
const TRANSITIONS: Record<JobState, JobState[]> = {
  draft: ['awaiting_approval', 'running', 'cancelled'],
  awaiting_approval: ['running', 'cancelled', 'draft'],
  running: ['verifying', 'failed', 'uncertain'],
  verifying: ['done', 'failed', 'uncertain'],
  done: ['rolled_back'],
  failed: ['rolled_back', 'running'], // yeniden deneme açıkça istenirse
  uncertain: ['done', 'failed', 'rolled_back'],
  rolled_back: [],
  cancelled: [],
};

export function canTransition(from: JobState, to: JobState): boolean {
  const allowed = TRANSITIONS[from];
  return !!allowed && allowed.includes(to);
}

/** Terminal durumlar: artık iş ilerlemez. */
export function isTerminal(state: JobState): boolean {
  return state === 'done' || state === 'rolled_back' || state === 'cancelled';
}

export function newJobId(now = Date.now(), rnd = Math.random()): string {
  return 'j-' + now.toString(36) + '-' + Math.floor(rnd * 1e9).toString(36);
}

function toJob(row: any): Job {
  return {
    id: String(row.id),
    kind: String(row.kind),
    source: row.source as JobSource,
    state: row.state as JobState,
    approval: row.approval as ApprovalPolicy,
    params: row.params == null ? null : String(row.params),
    preview: row.preview == null ? null : String(row.preview),
    result: row.result == null ? null : String(row.result),
    error: row.error == null ? null : String(row.error),
    attempts: Number(row.attempts ?? 0),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

export interface CreateJobInput {
  kind: string;
  source: JobSource;
  approval: ApprovalPolicy;
  params?: unknown;
  preview?: string | null;
  /** Başlangıç durumu: onay gerekiyorsa awaiting_approval, değilse draft */
  now?: number;
  id?: string;
}

export async function createJob(d: SqlDriver, input: CreateJobInput): Promise<Job> {
  const now = input.now ?? Date.now();
  const state: JobState = input.approval === 'required' ? 'awaiting_approval' : 'draft';
  const job: Job = {
    id: input.id ?? newJobId(now),
    kind: input.kind,
    source: input.source,
    state,
    approval: input.approval,
    params: input.params === undefined ? null : JSON.stringify(input.params),
    preview: input.preview ?? null,
    result: null,
    error: null,
    attempts: 0,
    createdAt: now,
    updatedAt: now,
  };
  await d.run(
    `INSERT INTO jobs (id, kind, source, state, approval, params, preview, result, error, attempts, createdAt, updatedAt)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
    [
      job.id,
      job.kind,
      job.source,
      job.state,
      job.approval,
      job.params,
      job.preview,
      job.result,
      job.error,
      job.attempts,
      job.createdAt,
      job.updatedAt,
    ]
  );
  return job;
}

export async function getJob(d: SqlDriver, id: string): Promise<Job | null> {
  const row = await d.one('SELECT * FROM jobs WHERE id = ?', [id]);
  return row ? toJob(row) : null;
}

/**
 * Durum geçişi. Geçiş izinli değilse `ok:false` döner — throw ETMEZ
 * (çağıran karar verir; UI'da sessizce düzeltmek için).
 */
export async function transitionJob(
  d: SqlDriver,
  id: string,
  to: JobState,
  patch: Partial<Pick<Job, 'result' | 'error' | 'preview'>> & { bumpAttempts?: boolean } = {},
  now = Date.now()
): Promise<{ ok: boolean; job?: Job; reason?: string }> {
  const job = await getJob(d, id);
  if (!job) return { ok: false, reason: 'not_found' };
  // Başlatma idempotent değildir: aynı onay/olay ikinci kez çalışmayı
  // sahiplenmemeli. Aksi halde iki yürütücü de aynı işi yazabilir.
  if (job.state === to) {
    if (to === 'running') return { ok: false, reason: 'iş zaten çalışıyor', job };
    return { ok: true, job };
  }
  if (!canTransition(job.state, to)) {
    return { ok: false, reason: `geçersiz geçiş: ${job.state} → ${to}`, job };
  }
  const update = await d.run(
    `UPDATE jobs
        SET state = ?, result = COALESCE(?, result), error = COALESCE(?, error),
            preview = COALESCE(?, preview),
            attempts = attempts + ?, updatedAt = ?
      WHERE id = ? AND state = ?`,
    [
      to,
      patch.result ?? null,
      patch.error ?? null,
      patch.preview ?? null,
      patch.bumpAttempts ? 1 : 0,
      now,
      id,
      job.state,
    ]
  );
  const next = await getJob(d, id);
  if (update.changes !== 1) {
    return { ok: false, reason: `iş durumu eşzamanlı değişti (${job.state} → ${next?.state ?? 'yok'})`, job: next ?? undefined };
  }
  return { ok: true, job: next ?? undefined };
}

export async function listJobs(
  d: SqlDriver,
  filter: { state?: JobState; states?: JobState[]; limit?: number } = {}
): Promise<Job[]> {
  const where: string[] = [];
  const params: unknown[] = [];
  if (filter.state) {
    where.push('state = ?');
    params.push(filter.state);
  }
  if (filter.states && filter.states.length) {
    where.push(`state IN (${filter.states.map(() => '?').join(',')})`);
    params.push(...filter.states);
  }
  params.push(Math.max(1, Math.min(filter.limit ?? 50, 200)));
  const rows = await d.all(
    `SELECT * FROM jobs ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY createdAt DESC LIMIT ?`,
    params
  );
  return rows.map(toJob);
}

/**
 * AÇILIŞ UZLAŞTIRMA.
 *
 * Süreç öldüyse `running` / `verifying` durumunda kalmış işler vardır.
 * Bunlar körlemesine tekrar EDİLMEZ. Yapılanlar:
 *   1) Her iş `uncertain`'a çekilir (geçiş izinli: running→uncertain, verifying→uncertain)
 *   2) `job_items` içinde `applied` olanlar korunur → hangi kaydın gerçekten
 *      değiştiği görünür kalır (kısmi sonuç gizlenmez).
 *   3) İş `uncertain` olarak listede KALIR; kullanıcı karar verir.
 *
 * @returns uzlaştırılan işler
 */
export async function reconcileInterruptedJobs(
  d: SqlDriver,
  now = Date.now()
): Promise<{ reconciled: Job[] }> {
  const stuck = await d.all(
    `SELECT * FROM jobs WHERE state IN ('running','verifying','draft','awaiting_approval') ORDER BY createdAt ASC`
  );
  const reconciled: Job[] = [];

  for (const raw of stuck) {
    const job = toJob(raw);
    // `draft` ve `awaiting_approval` hiç başlamamıştır → güvenle iptal edilir,
    // "sonucu doğrulanamadı" demek yanlış olur.
    if (job.state === 'draft' || job.state === 'awaiting_approval') {
      const r = await transitionJob(d, job.id, 'cancelled', { error: 'Uygulama kapandı, iş başlamadı' }, now);
      if (r.ok && r.job) reconciled.push(r.job);
      continue;
    }
    const pending = await d.all(
      `SELECT * FROM job_items WHERE jobId = ? AND state = 'pending'`,
      [job.id]
    );
    const applied = await d.all(
      `SELECT * FROM job_items WHERE jobId = ? AND state = 'applied'`,
      [job.id]
    );
    const note =
      `Yarım kaldı. Uygulanmış kayıt: ${applied.length}, beklemede: ${pending.length}. ` +
      `Sonuç doğrulanamadı; otomatik tekrar denenmedi.`;
    const r = await transitionJob(d, job.id, 'uncertain', { error: note }, now);
    if (r.ok && r.job) reconciled.push(r.job);
  }

  return { reconciled };
}

/** İş öğeleri — çok kayıtlı işlemlerde kısmi sonucu görünür tutar. */
export async function addJobItem(
  d: SqlDriver,
  item: JobItem
): Promise<void> {
  await d.run(
    `INSERT OR REPLACE INTO job_items (jobId, idx, recordId, expectedVersion, state, snapshotRef, error)
     VALUES (?,?,?,?,?,?,?)`,
    [item.jobId, item.idx, item.recordId, item.expectedVersion, item.state, item.snapshotRef, item.error]
  );
}

export async function setJobItemState(
  d: SqlDriver,
  jobId: string,
  idx: number,
  state: JobItem['state'],
  error: string | null = null
): Promise<void> {
  await d.run(`UPDATE job_items SET state = ?, error = ? WHERE jobId = ? AND idx = ?`, [
    state,
    error,
    jobId,
    idx,
  ]);
}

export async function listJobItems(d: SqlDriver, jobId: string): Promise<JobItem[]> {
  const rows = await d.all(`SELECT * FROM job_items WHERE jobId = ? ORDER BY idx ASC`, [jobId]);
  return rows.map((r: any) => ({
    jobId: String(r.jobId),
    idx: Number(r.idx),
    recordId: r.recordId == null ? null : String(r.recordId),
    expectedVersion: r.expectedVersion == null ? null : Number(r.expectedVersion),
    state: r.state as JobItem['state'],
    snapshotRef: r.snapshotRef == null ? null : String(r.snapshotRef),
    error: r.error == null ? null : String(r.error),
  }));
}

/** Aynı işin iki kez uygulanmasını engelleyen yardımcı (UI çift dokunuş). */
export function isActiveState(state: JobState): boolean {
  return state === 'running' || state === 'verifying';
}
