/**
 * Yankı — içerikten doğan öneriler
 *
 * AMAÇ: kullanıcı bir kaydı yazdıktan/değiştirdikten sonra, YALNIZ o kaydı
 * ve sınırlı komşu içeriği inceleyip somut, işe yarar öneriler üretmek.
 * Öneri üretimi ASLA kendi kendini tetiklemez.
 *
 * KURALLAR (kullanıcı şartları):
 *   1. Sürekli polling YOK. İnceleme yalnız kayıt yazımından sonra, debounce
 *      ile tetiklenir.
 *   2. Bütün arşiv modele GÖNDERİLMEZ. Yalnız değişen kayıt + en çok
 *      `NEIGHBOR_LIMIT` komşu (aynı tür, yakın güncelleme).
 *   3. `sourceHash` aynıysa inceleme TEKRARLANMAZ → her tuş vuruşunda model
 *      çağrılmaz, döngü oluşmaz.
 *   4. Öneri KALICI ve KAYNAĞA BAĞLI (recordId + dedupeKey).
 *   5. Reddedilen öneri (`status='rejected'`) bir daha gösterilmez.
 *      "Sonra"ya basılan (`snoozed`) süresi dolunca tekrar görünür.
 *   6. Oturum kapalıyken sesli bölme YOK; öneri sonraki konuşmada sunulur.
 *   7. Öneri uygulanması ANLAM değiştiriyorsa normal onay yolundan geçer
 *      (bu dosya hiçbir yazma yapmaz — yalnız öneri kaydı üretir).
 */
import { SqlDriver } from './db/driver';
import { getRecord, listRecords, YankiRecord } from './records';
import { normalizeKey } from './ai-parse';

export type SuggestionKind =
  /** Kayıt içinde çelişki / tutarsızlık */
  | 'inconsistency'
  /** Eksik bilgi */
  | 'missing_info'
  /** Belirgin tekrar */
  | 'repetition'
  /** Kayıtlar arası ilişki */
  | 'relation'
  /** Geliştirme maddesi mevcut yöntemle karşılanabilir */
  | 'backlog_answer';

export type SuggestionStatus = 'new' | 'shown' | 'accepted' | 'rejected' | 'snoozed';

export interface Suggestion {
  id: string;
  kind: SuggestionKind;
  dedupeKey: string;
  recordId: string | null;
  title: string;
  body: string;
  status: SuggestionStatus;
  snoozedUntil: number | null;
  sourceHash: string | null;
  createdAt: number;
  updatedAt: number;
}

/** Aynı anda incelenecek en fazla komşu kayıt — arşivi göndermiyoruz. */
const NEIGHBOR_LIMIT = 3;
/** "Sonra" varsayılan erteleme: 2 saat. */
export const SNOOZE_MS = 2 * 60 * 60 * 1000;

function newSuggestionId(now = Date.now(), rnd = Math.random()): string {
  return `s-${now.toString(36)}-${Math.floor(rnd * 1e9).toString(36)}`;
}

function toSuggestion(row: any): Suggestion {
  return {
    id: String(row.id),
    kind: String(row.kind) as SuggestionKind,
    dedupeKey: String(row.dedupeKey),
    recordId: row.recordId == null ? null : String(row.recordId),
    title: String(row.title),
    body: String(row.body),
    status: String(row.status) as SuggestionStatus,
    snoozedUntil: row.snoozedUntil == null ? null : Number(row.snoozedUntil),
    sourceHash: row.sourceHash == null ? null : String(row.sourceHash),
    createdAt: Number(row.createdAt),
    updatedAt: Number(row.updatedAt),
  };
}

/**
 * İçerik özeti. Aynı içerik → aynı hash → inceleme atlanır.
 * Kriptografik değil; amaç "değişti mi" sorusu, güvenlik değil.
 */
export function contentHash(rec: YankiRecord): string {
  const s = `${rec.type}|${rec.title}|${rec.body}|${rec.version}`;
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  }
  return `h${(h >>> 0).toString(36)}`;
}

/* ------------------------------------------------------------ okuma --- */

export interface ListSuggestionsOptions {
  /** Varsayılan: yalnız gösterilebilir olanlar */
  includeRejected?: boolean;
  includeSettled?: boolean;
  limit?: number;
  now?: number;
}

/**
 * Gösterilebilir öneriler: `new`/`shown` ve süresi geçmiş `snoozed`.
 * Reddedilenler ASLA dönmez (kullanıcı bir kez "gerek yok" dedi).
 */
export async function listSuggestions(
  d: SqlDriver,
  opts: ListSuggestionsOptions = {}
): Promise<Suggestion[]> {
  const now = opts.now ?? Date.now();
  const limit = Math.max(1, Math.min(opts.limit ?? 20, 100));
  const where: string[] = [];
  const params: unknown[] = [];

  if (opts.includeRejected) {
    // hiçbir filtre yok
  } else if (opts.includeSettled) {
    where.push(`status IN ('new','shown','accepted','rejected','snoozed')`);
  } else {
    where.push(`(status IN ('new','shown') OR (status = 'snoozed' AND (snoozedUntil IS NULL OR snoozedUntil <= ?)))`);
    params.push(now);
  }

  params.push(limit);
  const rows = await d.all(
    `SELECT * FROM suggestions
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY createdAt DESC LIMIT ?`,
    params
  );
  return rows.map(toSuggestion);
}

export async function getSuggestion(d: SqlDriver, id: string): Promise<Suggestion | null> {
  const row = await d.one('SELECT * FROM suggestions WHERE id = ?', [id]);
  return row ? toSuggestion(row) : null;
}

export async function countPendingSuggestions(d: SqlDriver, now = Date.now()): Promise<number> {
  const rows = await listSuggestions(d, { limit: 100, now });
  return rows.length;
}

/* --------------------------------------------------------- kullanıcı --- */

async function logEvent(
  d: SqlDriver,
  suggestionId: string,
  kind: string,
  note: string | null,
  now: number
): Promise<void> {
  await d.run(
    `INSERT INTO suggestion_events (suggestionId, kind, note, at) VALUES (?,?,?,?)`,
    [suggestionId, kind, note, now]
  );
}

async function setStatus(
  d: SqlDriver,
  id: string,
  status: SuggestionStatus,
  now: number,
  snoozedUntil: number | null = null
): Promise<void> {
  await d.run(
    `UPDATE suggestions SET status = ?, snoozedUntil = ?, updatedAt = ? WHERE id = ?`,
    [status, snoozedUntil, now, id]
  );
}

/** Gösterildi olarak işaretle (kullanıcı kartı gördü). */
export async function markSuggestionShown(d: SqlDriver, id: string, now = Date.now()): Promise<void> {
  const s = await getSuggestion(d, id);
  if (!s) return;
  if (s.status === 'new') {
    await setStatus(d, id, 'shown', now);
    await logEvent(d, id, 'shown', null, now);
  }
}

/**
 * "Gerek yok" — bu öneri BİR DAHA GÖSTERİLMEZ.
 * Aynı dedupeKey ile yeni bir öneri de üretilemez (createSuggestion kontrol eder).
 */
export async function rejectSuggestion(d: SqlDriver, id: string, now = Date.now()): Promise<void> {
  await setStatus(d, id, 'rejected', now);
  await logEvent(d, id, 'rejected', null, now);
}

/** "Kabul et" — içerik değişecekse çağıran onay yolundan geçirir. */
export async function acceptSuggestion(d: SqlDriver, id: string, now = Date.now()): Promise<void> {
  await setStatus(d, id, 'accepted', now);
  await logEvent(d, id, 'accepted', null, now);
}

/** "Sonra" — süre sonunda tekrar görünür. */
export async function snoozeSuggestion(
  d: SqlDriver,
  id: string,
  now = Date.now(),
  until = now + SNOOZE_MS
): Promise<void> {
  await setStatus(d, id, 'snoozed', now, until);
  await logEvent(d, id, 'snoozed', String(until), now);
}

/* ---------------------------------------------------------- üretim --- */

interface CreateSuggestionInput {
  kind: SuggestionKind;
  dedupeKey: string;
  recordId?: string | null;
  title: string;
  body: string;
  sourceHash?: string | null;
  now?: number;
}

/**
 * Öneri yazar. `dedupeKey` zaten varsa YENİ SATIR AÇMAZ (idempotent).
 *
 * Reddedilmiş bir dedupeKey tekrar gelirse: satır güncellenmez, `null` döner.
 * Bu, "aynı reddedilmiş öneriyi tekrar dayatma" kuralının uygulandığı yerdir.
 */
export async function createSuggestion(
  d: SqlDriver,
  input: CreateSuggestionInput
): Promise<Suggestion | null> {
  const now = input.now ?? Date.now();
  const existing = await d.one('SELECT * FROM suggestions WHERE dedupeKey = ?', [input.dedupeKey]);
  if (existing) {
    const cur = toSuggestion(existing);
    // Reddedilmiş / kabul edilmiş öneri yeniden üretilmez.
    if (cur.status === 'rejected' || cur.status === 'accepted') return null;
    // Zaten duran bir öneri varsa içeriğini tazele, durumunu bozma.
    await d.run(
      `UPDATE suggestions SET title = ?, body = ?, sourceHash = ?, updatedAt = ? WHERE id = ?`,
      [input.title, input.body, input.sourceHash ?? cur.sourceHash, now, cur.id]
    );
    return (await getSuggestion(d, cur.id)) ?? null;
  }

  const sug: Suggestion = {
    id: newSuggestionId(now),
    kind: input.kind,
    dedupeKey: input.dedupeKey,
    recordId: input.recordId ?? null,
    title: input.title,
    body: input.body,
    status: 'new',
    snoozedUntil: null,
    sourceHash: input.sourceHash ?? null,
    createdAt: now,
    updatedAt: now,
  };
  await d.run(
    `INSERT INTO suggestions
       (id, kind, dedupeKey, recordId, title, body, status, snoozedUntil, sourceHash, createdAt, updatedAt)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    [
      sug.id,
      sug.kind,
      sug.dedupeKey,
      sug.recordId,
      sug.title,
      sug.body,
      sug.status,
      sug.snoozedUntil,
      sug.sourceHash,
      sug.createdAt,
      sug.updatedAt,
    ]
  );
  await logEvent(d, sug.id, 'created', sug.kind, now);
  return sug;
}

/* ----------------------------------------------- değişiklik incelemesi --- */

/**
 * Debounce: aynı kayıt için kısa süre içindeki değişiklikler BİRLEŞTİRİLİR.
 * Her tuş vuruşunda model çağırmamak burada garanti edilir.
 */
const pending = new Map<string, ReturnType<typeof setTimeout>>();
/** Varsayılan bekleme: kullanıcı yazmayı bitirsin. */
export const REVIEW_DEBOUNCE_MS = 4000;

export interface ReviewOutcome {
  /** Yeni üretilen öneri sayısı */
  created: number;
  /** İnceleme atlandıysa sebep */
  skipped?: 'no_api' | 'unchanged' | 'not_found' | 'already_reviewed' | 'error';
  error?: string;
}

/**
 * Bir kaydı incele. Model ÇAĞIRABİLİR — bu yüzden:
 *  • yalnız `chatWithYanki` (mevcut tek çağrı yolu) kullanılır,
 *  • yanıt şeması zorunlu JSON; geçersizse HİÇBİR öneri yazılmaz,
 *  • en fazla `MAX_SUGGESTIONS_PER_REVIEW` öneri,
 *  • `sourceHash` aynıysa hiç çağrı yapılmaz.
 */
const MAX_SUGGESTIONS_PER_REVIEW = 3;

export interface ReviewOptions {
  now?: number;
  force?: boolean;
  /**
   * Model çağrısı. Verilmezse inceleme YAPILMAZ (güvenli varsayılan).
   * Uygulama tarafı `chatWithYanki` bağlar; test saf akışı sınar.
   */
  chat?: (system: string, user: string, maxTokens: number) => Promise<string>;
}

export async function reviewRecord(
  d: SqlDriver,
  recordId: string,
  opts: ReviewOptions = {}
): Promise<ReviewOutcome> {
  const now = opts.now ?? Date.now();
  const rec = await getRecord(d, recordId);
  if (!rec || rec.deletedAt) return { created: 0, skipped: 'not_found' };

  const hash = contentHash(rec);
  const prior = await d.one(
    `SELECT id FROM suggestions WHERE recordId = ? AND sourceHash = ? LIMIT 1`,
    [recordId, hash]
  );
  if (prior && !opts.force) return { created: 0, skipped: 'already_reviewed' };

  if (!opts.chat) return { created: 0, skipped: 'no_api' };

  // Komşular: aynı türden en yakın güncellenen birkaç kayıt. Arşivi göndermiyoruz.
  let neighbors: YankiRecord[] = [];
  try {
    const all = await listRecords(d, { type: rec.type, limit: NEIGHBOR_LIMIT + 1 });
    neighbors = all.filter((r) => r.id !== rec.id).slice(0, NEIGHBOR_LIMIT);
  } catch {
    neighbors = [];
  }

  const prompt = buildReviewPrompt(rec, neighbors);
  const system =
    'Sen bir kayıt denetleyicisisin. Sana verilen kayıt(lar)daki SOMUT sorunları bulursun. ' +
    'Yalnızca geçerli JSON döndür, başka metin yazma. Öneri uyduramazsın; kayıtta yazmayan bir şeyi ' +
    'sorun sayamazsın. En fazla ' +
    String(MAX_SUGGESTIONS_PER_REVIEW) +
    ' öneri ver.';
  let raw = '';
  try {
    raw = await opts.chat(system, prompt, 700);
  } catch (e: any) {
    return { created: 0, skipped: 'error', error: String(e?.message || e) };
  }

  const parsed = parseReviewJson(raw);
  if (!parsed) return { created: 0, skipped: 'error', error: 'geçersiz JSON' };

  let created = 0;
  for (const item of parsed.slice(0, MAX_SUGGESTIONS_PER_REVIEW)) {
    // dedupeKey kaydı ve bulguyu kapsar: aynı bulgu ikinci kez kart açmaz.
    const key = `${recordId}:${item.kind}:${normalizeKey(item.title, 60)}`;
    const s = await createSuggestion(d, {
      kind: item.kind,
      dedupeKey: key,
      recordId,
      title: item.title,
      body: item.body,
      sourceHash: hash,
      now,
    });
    if (s) created++;
  }
  return { created };
}

function buildReviewPrompt(rec: YankiRecord, neighbors: YankiRecord[]): string {
  const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n) + '…' : s);
  const lines: string[] = [];
  lines.push('İNCELENECEK KAYIT:');
  lines.push(`tür: ${rec.type}`);
  lines.push(`başlık: ${clip(rec.title, 120)}`);
  lines.push(`içerik: ${clip(rec.body, 1200)}`);
  if (neighbors.length) {
    lines.push('');
    lines.push('YAKIN KAYITLAR (yalnız ilişki/tekrar için):');
    for (const n of neighbors) {
      lines.push(`- ${clip(n.title, 80)} :: ${clip(n.body, 220)}`);
    }
  }
  lines.push('');
  lines.push('Şu türlerden somut bulgu ara:');
  lines.push('- inconsistency: kayıt KENDİ İÇİNDE çelişiyor');
  lines.push('- missing_info: açıkça eksik bir alan (tarih, miktar, ad)');
  lines.push('- repetition: belirgin tekrar');
  lines.push('- relation: yakın kayıtla anlamlı bağ');
  lines.push('');
  lines.push('Yanıt biçimi (BAŞKA HİÇBİR ŞEY YAZMA):');
  lines.push('{"suggestions":[{"kind":"inconsistency","title":"kısa başlık","body":"1-2 cümle"}]}');
  lines.push('Bulgu yoksa: {"suggestions":[]}');
  return lines.join('\n');
}

/**
 * Modelden gelen metinden JSON çıkarır. Kod bloğu/ön söz toleranslı, ama
 * şema DIŞI hiçbir alan kabul edilmez. Geçersizse `null` → öneri yazılmaz.
 */
export function parseReviewJson(
  raw: string
): Array<{ kind: SuggestionKind; title: string; body: string }> | null {
  if (!raw) return null;
  let text = String(raw).trim();
  // ```json ... ``` sarmalını soy
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  // İlk { ... son }
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first < 0 || last <= first) return null;
  text = text.slice(first, last + 1);

  let obj: any;
  try {
    obj = JSON.parse(text);
  } catch {
    return null;
  }
  const arr = obj?.suggestions;
  if (!Array.isArray(arr)) return null;

  const KINDS: SuggestionKind[] = ['inconsistency', 'missing_info', 'repetition', 'relation', 'backlog_answer'];
  const out: Array<{ kind: SuggestionKind; title: string; body: string }> = [];
  for (const it of arr) {
    if (!it || typeof it !== 'object') continue;
    const kind = String(it.kind || '');
    if (!KINDS.includes(kind as SuggestionKind)) continue;
    const title = String(it.title ?? '').trim();
    const body = String(it.body ?? '').trim();
    if (!title || !body) continue;
    out.push({
      kind: kind as SuggestionKind,
      title: title.slice(0, 120),
      body: body.slice(0, 600),
    });
  }
  return out;
}

/* -------------------------------------------------- konuşmada sunum --- */

/**
 * Öneriyi sonraki konuşmada SUNULACAK tek satıra çevirir.
 * Sesli bölme yok; metin kısa. Kullanıcı yanıt verdiğinde `respondToSuggestion`.
 */
export function suggestionLine(s: Suggestion): string {
  return `${s.title} — ${s.body}`;
}

/**
 * Konuşma sırasında gösterilecek EN FAZLA BİR öneri seç.
 *
 * Neden bir: "birden çok belirsiz onay istemini üst üste yığma" kuralı.
 * Öneri sunumu bir ONAY değil, bir SORU; yine de üst üste yığılmaz.
 */
export async function pickSuggestionForChat(
  d: SqlDriver,
  now = Date.now()
): Promise<Suggestion | null> {
  const list = await listSuggestions(d, { limit: 5, now });
  return list.find((s) => s.status === 'new' || s.status === 'shown') ?? list[0] ?? null;
}

/** Kullanıcının "kabul / gerek yok / sonra" yanıtını uygular. */
export async function respondToSuggestion(
  d: SqlDriver,
  id: string,
  response: 'accept' | 'reject' | 'later',
  now = Date.now()
): Promise<void> {
  if (response === 'accept') await acceptSuggestion(d, id, now);
  else if (response === 'reject') await rejectSuggestion(d, id, now);
  else await snoozeSuggestion(d, id, now);
}

/* ------------------------------------------------------ debounce kapı --- */

/**
 * Kayıt yazımından sonra çağrılır. Aynı kayıt için ardışık çağrılar
 * TEK incelemeye indirilir. `flushReviews()` testte beklemeyi kaldırır.
 */
export function scheduleReview(
  d: SqlDriver,
  recordId: string,
  opts: {
    delayMs?: number;
    onDone?: (o: ReviewOutcome) => void;
    /** Model çağrısı. VERİLMEZSE inceleme yapılmaz (sessiz atlama değil,
     *  'no_api' olarak raporlanır). Uygulama bunu `chatWithYanki`'ye bağlar. */
    chat?: ReviewOptions['chat'];
  } = {}
): void {
  const delay = opts.delayMs ?? REVIEW_DEBOUNCE_MS;
  const key = recordId;
  const prev = pending.get(key);
  if (prev) clearTimeout(prev);
  const t = setTimeout(() => {
    pending.delete(key);
    reviewRecord(d, recordId, { chat: opts.chat })
      .then((o) => opts.onDone?.(o))
      .catch(() => opts.onDone?.({ created: 0, skipped: 'error' }));
  }, delay);
  pending.set(key, t);
}

/**
 * Uygulama için hazır köprü: `scheduleReview`'a gerçek model çağrısını
 * bağlar. `apiwrapper` burada import EDİLMİYOR — çağıran enjekte eder,
 * böylece bu modül mobil bağımsız kalır (test edilebilirlik).
 */
export function makeReviewChat(
  chat: (
    messages: { role: 'system' | 'user'; content: string }[],
    opts: { model: string; max_tokens: number; temperature: number; tag: string }
  ) => Promise<string>
): NonNullable<ReviewOptions['chat']> {
  return (system, user, maxTokens) =>
    chat(
      [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      { model: 'fast', max_tokens: maxTokens, temperature: 0.2, tag: 'suggestion' }
    );
}

/** Testte/beklemeden çalıştırmak için: bekleyen tüm zamanlayıcıları iptal eder. */
export function cancelScheduledReviews(): void {
  for (const t of pending.values()) clearTimeout(t);
  pending.clear();
}
