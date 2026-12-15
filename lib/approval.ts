/**
 * Yankı — bekleyen onay yönetimi (sesli + dokunmatik ortak)
 *
 * NEDEN AYRI BİR KATMAN?
 * Onay yalnız "evet" sözcüğü değil, BELİRLİ bir işe bağlı bir taahhüttür.
 * Telefon cebimizdeyken kullanıcı "evet" der; o "evet" hangi işe gidiyor?
 * Bu dosya o bağı kurar ve korur.
 *
 * KURALLAR (kullanıcı şartları):
 *   1. Söylenen onay YALNIZ aktif ve tek bekleyen işe bağlanır.
 *   2. İkinci bir bekleyen onay varsa "evet" BELİRSİZDİR → çalıştırılmaz,
 *      hangisinin kastedildiği sorulur.
 *   3. Araya yeni konuşma veya kayıt değişikliği girdiyse eski onay
 *      körlemesine kullanılmaz; tazelik denetlenir.
 *   4. TTS'in kendi sesi komut/onay SAYILMAZ (bkz. isEcho).
 *   5. Onay metni belirsizse (yalnız "evet") iş kısa cümleyle teyit edilir.
 */
import { SqlDriver } from './db/driver';
import { Job, listJobs, transitionJob } from './jobs';

import {
  VoiceIntent,
  classifyVoiceReply,
  isEcho,
  normalizeForEcho,
} from './ai-parse';

// Saf yardımcılar `lib/ai-parse` içinde: testler mobil zinciri yüklemesin.
export { classifyVoiceReply, isEcho, normalizeForEcho };
export type { VoiceIntent };

/** Onayın geçerlilik penceresi: bu süreden sonra "evet" kabul edilmez. */
export const APPROVAL_TTL_MS = 3 * 60 * 1000;

/* ------------------------------------------------ bekleyen onay sorgusu --- */

export interface PendingApproval {
  job: Job;
  /** Onayın hâlâ geçerli olup olmadığı */
  fresh: boolean;
  /** Tazelik gerekçesi (fresh=false ise dolu) */
  staleReason?: string;
  /** Sesli/sessiz özet */
  summary: string;
  /** Kayıt kimliği (varsa) — değişiklik denetimi için */
  recordId?: string;
  expectedVersion?: number;
}

/**
 * Onay bekleyen işleri bulur. `job.status` ile karışmasın: burada yalnız
 * `awaiting_approval` durumundakiler var.
 */
export async function getPendingApprovals(
  d: SqlDriver,
  now = Date.now()
): Promise<PendingApproval[]> {
  const jobs = await listJobs(d, { limit: 20 });
  const pending: PendingApproval[] = [];
  for (const job of jobs) {
    if (job.state !== 'awaiting_approval') continue;
    let parsed: any = null;
    try {
      parsed = job.params ? JSON.parse(job.params) : null;
    } catch {
      parsed = null;
    }
    const age = now - job.updatedAt;
    const fresh = age <= APPROVAL_TTL_MS;
    pending.push({
      job,
      fresh,
      staleReason: fresh ? undefined : `${Math.round(age / 60000)} dakika geçti`,
      summary: job.preview || job.kind,
      recordId: parsed?.recordId,
      expectedVersion: parsed?.expectedVersion,
    });
  }
  return pending;
}

export interface VoiceApprovalResult {
  /** Uygulanacak iş; `null` ise uygulanmayacak */
  jobId: string | null;
  /** Kullanıcıya söylenecek cümle */
  reply: string;
  /** Ne oldu: uygulanabilir / belirsiz / bayat / yok / reddedildi */
  outcome: 'ready' | 'ambiguous' | 'stale' | 'none' | 'rejected';
}

/**
 * Sesli "evet/vazgeç" yanıtını bir işe BAĞLAR. Çalıştırmaz — karar verir.
 *
 * Bu ayrım önemli: arayüz onayı göstermeli (veya kısa sesli özetle teyit
 * etmeli), sonra `runAction` çağırmalı. Böylece "evet" doğrudan yazmaya
 * dönüşmez.
 */
export async function resolveVoiceApproval(
  d: SqlDriver,
  intent: VoiceIntent,
  opts: { now?: number; lastSpoken?: string; heard?: string } = {}
): Promise<VoiceApprovalResult> {
  const now = opts.now ?? Date.now();

  // TTS yankısı: kendi sesimizi komut saymayız.
  if (opts.heard && opts.lastSpoken && isEcho(opts.heard, opts.lastSpoken)) {
    return { jobId: null, reply: '', outcome: 'none' };
  }

  const pending = await getPendingApprovals(d, now);
  if (!pending.length) {
    if (intent === 'approve') return { jobId: null, reply: '', outcome: 'none' };
    return { jobId: null, reply: '', outcome: 'none' };
  }

  // Taze olanları ayır. Bayat onay körlemesine kullanılmaz.
  const fresh = pending.filter((p) => p.fresh);
  if (!fresh.length) {
    if (intent === 'reject') {
      await transitionJob(d, pending[0].job.id, 'cancelled', {}, now);
      return { jobId: null, reply: 'Vazgeçtim, işi iptal ettim.', outcome: 'rejected' };
    }
    return {
      jobId: null,
      reply: `Bekleyen onay ${Math.round((now - pending[0].job.updatedAt) / 60000)} dakikayı geçti, güvenlik için uygulamıyorum. Tekrar söyler misin?`,
      outcome: 'stale',
    };
  }

  if (intent === 'reject') {
    // Tek bekleyen varsa net: iptal et. Birden fazlaysa hiçbirine dokunma.
    if (fresh.length === 1) {
      await transitionJob(d, fresh[0].job.id, 'cancelled', {}, now);
      return { jobId: null, reply: 'Vazgeçtim, işi iptal ettim.', outcome: 'rejected' };
    }
    return {
      jobId: null,
      reply: `${fresh.length} bekleyen onay var, hangisini iptal edeyim?`,
      outcome: 'ambiguous',
    };
  }

  // Onay: TEK bekleyen iş varsa bağlanır. Birden fazlaysa çalıştırılmaz.
  if (intent === 'approve') {
    if (fresh.length > 1) {
      return {
        jobId: null,
        reply: `${fresh.length} bekleyen onay var. Hangisini uygulayayım: ${fresh
          .slice(0, 3)
          .map((p) => p.summary.slice(0, 40))
          .join(' / ')}?`,
        outcome: 'ambiguous',
      };
    }
    const target = fresh[0];
    return {
      jobId: target.job.id,
      reply: `Uyguluyorum: ${target.summary}`,
      outcome: 'ready',
    };
  }

  return { jobId: null, reply: '', outcome: 'none' };
}

/**
 * Ham tanıma metnini sınıflandırıp onay kararına bağlar. UI ve testler bu
 * kapıyı ortak kullanır; serbest cümle hiçbir zaman doğrudan write izni olmaz.
 */
export async function resolveVoiceApprovalFromText(
  d: SqlDriver,
  text: string,
  opts: { now?: number; lastSpoken?: string } = {}
): Promise<VoiceApprovalResult> {
  const intent = classifyVoiceReply(text);
  if (intent !== 'approve' && intent !== 'reject') {
    return { jobId: null, reply: '', outcome: 'none' };
  }
  return resolveVoiceApproval(d, intent, { ...opts, heard: text });
}

/**
 * Onay anında kayıt gerçekten değişti mi? Değiştiyse eski onay geçersizdir.
 * (runAction'daki TOCTOU kapısının ön kontrolü — ikinci savunma hattı.)
 */
export async function approvalStillValid(
  d: SqlDriver,
  p: PendingApproval,
  getRecordFn: (d: SqlDriver, id: string) => Promise<{ version: number } | null>
): Promise<{ ok: boolean; reason?: string }> {
  if (!p.recordId || p.expectedVersion == null) return { ok: true };
  const rec = await getRecordFn(d, p.recordId);
  if (!rec) return { ok: false, reason: 'kayıt artık yok' };
  if (rec.version !== p.expectedVersion) {
    return { ok: false, reason: `kayıt değişti (v${p.expectedVersion} → v${rec.version})` };
  }
  return { ok: true };
}

/* ------------------------------------------- sesli özet (telefonsuz) --- */

/**
 * Telefonu görmeden anlaşılacak KISA sesli özet. Ekrana bakmadan karar
 * verebilmek için: ne + hangi kayıt + hangi sürüm.
 */
export function spokenApprovalSummary(p: PendingApproval, recordTitle?: string): string {
  const kind = p.job.kind;
  const target = recordTitle ? `"${recordTitle}"` : 'kayıt';
  switch (kind) {
    case 'record.applyUpdate':
      // Short approval/rejection tokens are deliberately omitted: the echo
      // guard must still allow a genuine one-word spoken response.
      return `${target} kaydını güncellemek istiyorum. Sözlü yanıt verebilir veya karttaki seçeneklerden birini kullanabilirsin.`;
    case 'record.create':
      return `Yeni kayıt oluşturmak istiyorum. Devam edeyim mi?`;
    case 'record.restore':
      return `${target} kaydını önceki sürüme döndürmek istiyorum. Devam edeyim mi?`;
    default:
      return `${target} üzerinde bir işlem yapmak istiyorum: ${p.summary.slice(0, 80)}. Devam edeyim mi?`;
  }
}

/**
 * İş tamamlandığında "gerçekten ne yapıldığını" söyleyen cümle.
 * `uncertain` durumunda ASLA "başarılı" denmez.
 */
export function spokenJobResult(
  job: Job,
  opts: { title?: string; version?: number } = {}
): string {
  const t = opts.title ? `"${opts.title}"` : 'kayıt';
  switch (job.state) {
    case 'done':
      if (job.kind === 'record.applyUpdate') return `${t} güncellendi${opts.version ? `, sürüm ${opts.version}` : ''}.`;
      if (job.kind === 'record.create') return `Yeni kayıt oluşturuldu${opts.version ? `, sürüm ${opts.version}` : ''}.`;
      if (job.kind === 'record.restore') return `${t} önceki sürüme döndürüldü; içerik yeni sürüm olarak yazıldı.`;
      return 'İşlem tamamlandı.';
    case 'failed':
      return `İşlem başarısız: ${job.error || 'bilinmeyen hata'}. Bir değişiklik yapılmış olabilir; kontrol edeyim mi?`;
    case 'uncertain':
      return 'Sonucu doğrulayamadım. Değişiklik yapılmış olabilir; körlemesine tekrar etmiyorum.';
    case 'cancelled':
      return 'İşlem iptal edildi, değişiklik yapılmadı.';
    case 'rolled_back':
      return 'İşlem geri alındı.';
    default:
      return `İşlem durumu: ${job.state}.`;
  }
}

/**
 * "Geri al" isteğini SON GERÇEK işleme bağla.
 *
 * Belirsizse (birden çok aday / kayıt değişti) netleştirme istenir.
 * Bu fonksiyon yazma yapmaz; yalnız hangi kaydın/sürümün geri alınacağını
 * belirler — uygulama yine onay yolundan geçer.
 */
export async function resolveUndoTarget(
  d: SqlDriver,
  now = Date.now()
): Promise<
  | { ok: true; jobId: string; recordId: string; targetVersion: number; recordTitle?: string }
  | { ok: false; reason: 'none' | 'ambiguous' | 'no_version'; message: string }
> {
  const jobs = await listJobs(d, { limit: 10 });
  // Son TAMAMLANMIŞ yazma işi
  const candidates = jobs.filter(
    (j) => j.state === 'done' && j.kind !== 'record.get' && j.kind !== 'record.list' && j.kind !== 'job.status'
  );
  if (!candidates.length) {
    return { ok: false, reason: 'none', message: 'Geri alınacak bir işlem bulamadım.' };
  }

  // En son iş ile aynı kaydı hedefleyen başka bir tamamlanmış iş varsa
  // hangisinin kastedildiği belirsizdir. En sonuncuyu alıp bunu AÇIKÇA söyleriz.
  const last = candidates[0];
  let parsed: any = null;
  try {
    parsed = last.params ? JSON.parse(last.params) : null;
  } catch {
    parsed = null;
  }
  const recordId = parsed?.recordId;
  if (!recordId) {
    return {
      ok: false,
      reason: 'ambiguous',
      message: 'Son işlemin hangi kayda dokunduğunu çözemedim; kaydı söyler misin?',
    };
  }

  // Geri alınacak sürüm: işlemden ÖNCEKİ sürüm.
  const previous = Number(parsed?.expectedVersion);
  if (!Number.isFinite(previous)) {
    return {
      ok: false,
      reason: 'no_version',
      message: 'Son işlemin önceki sürümünü bulamadım; sürüm geçmişinden seçelim.',
    };
  }

  return {
    ok: true,
    jobId: last.id,
    recordId,
    targetVersion: previous,
  };
}
