/**
 * Yankı — geliştirme listesi (backlog)
 *
 * NEDEN `records` ÜZERİNE KURULU?
 * Ayrı bir tablo açmak, aynı kayıt mantığını (sürüm, arama, onay, geri alma)
 * ikinci kez yazmak demekti. Backlog maddeleri `type='backlog'` kayıtlardır;
 * böylece Kayıtlar ekranında görünür, aranır, sürümlenir ve düzenlenebilir.
 *
 * MADDE İÇERİĞİ (kullanıcı şartı):
 *   • İstenen şey       → title + body "İSTEK: ..."
 *   • Kısa örnek        → body "ÖRNEK: ..."
 *   • Neden yapılamadı  → body "NEDEN: ..."
 *   • Eksik yetenek     → body "EKSİK: ..."
 *   • İlgili kayıt/iş   → meta.ilgili
 *   • Durum             → meta.durum: 'acik' | 'planlandi' | 'kapandi'
 *
 * KURALLAR:
 *   1. Her sohbet sorusu backlog'a DÖNÜŞMEZ. Yalnız açıkça "bunu ekle"
 *      denildiğinde veya SOMUT bir işlem desteklenmediği için başarısız
 *      olduğunda kaydedilir.
 *   2. Aynı başarısızlık için sürekli yeni madde AÇILMAZ: `backlogKey` aynıysa
 *      mevcut maddenin tekrar metası artar.
 *   3. Backlog `meta` alanı kayıt içeriğidir; her değişiklik sürümlenir.
 *      Senkron sayaç/durum yazımı kendi başına asenkron bir iş oluşturmaz.
 *   4. Ayrı fikirler onaysız BİRLEŞTİRİLMEZ.
 *   5. AI burada yazanı "mevcut yetenek" sanmamalı → `isKnownCapability()`.
 */
import { SqlDriver } from './db/driver';
import {
  YankiRecord,
  createRecord,
  getRecord,
  listRecords,
  searchRecords,
  updateRecord,
  RecordType,
} from './records';

export type BacklogStatus = 'acik' | 'planlandi' | 'kapandi';

export interface BacklogItem {
  record: YankiRecord;
  istek: string;
  ornek?: string;
  neden?: string;
  eksik?: string;
  ilgili?: string;
  durum: BacklogStatus;
  /** Kaç kez aynı istek tekrar geldi */
  tekrar?: number;
}

const TYPE: RecordType = 'backlog';

function parseBody(body: string): Pick<BacklogItem, 'istek' | 'ornek' | 'neden' | 'eksik'> {
  const out: any = {};
  for (const rawLine of body.split('\n')) {
    const line = rawLine.trim();
    const m = line.match(/^(İSTEK|ORNEK|ÖRNEK|NEDEN|EKSİK|İLGİLİ|ILGILI)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLocaleUpperCase('tr-TR');
    const val = m[2].trim();
    if (!val) continue;
    if (key === 'İSTEK') out.istek = val;
    else if (key === 'ÖRNEK' || key === 'ORNEK') out.ornek = val;
    else if (key === 'NEDEN') out.neden = val;
    else if (key === 'EKSİK') out.eksik = val;
  }
  return out;
}

function parseMeta(value: string | null): Record<string, any> {
  if (!value) return {};
  try {
    const parsed = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function toItem(rec: YankiRecord): BacklogItem {
  const meta = parseMeta(rec.meta);
  const parsed = parseBody(rec.body);
  return {
    record: rec,
    istek: parsed.istek || rec.title,
    ornek: parsed.ornek,
    neden: parsed.neden,
    eksik: parsed.eksik,
    ilgili: meta?.ilgili,
    durum: (meta?.durum as BacklogStatus) || 'acik',
    tekrar: meta?.tekrar,
  };
}

/** Aynı istek/durum için kararlı anahtar — yeni madde açılmasını engeller. */
export function backlogKey(istek: string): string {
  return istek
    .toLocaleLowerCase('tr-TR')
    .replace(/İ/g, 'i')
    .replace(/[şığçöüâîû]/g, (c) => ({ ş: 's', ı: 'i', ğ: 'g', ç: 'c', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u' } as any)[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 70);
}

export interface AddBacklogInput {
  istek: string;
  ornek?: string;
  neden?: string;
  eksik?: string;
  ilgili?: string;
  now?: number;
}

export interface AddBacklogResult {
  item: BacklogItem;
  /** Mevcut maddeye olay eklendi mi (yeni satır açılmadı) */
  merged: boolean;
}

/**
 * Geliştirme listesine madde ekler — İDEMPOTENT.
 *
 * Aynı `backlogKey` ile ikinci kez çağrılırsa YENİ KAYIT AÇILMAZ; mevcut
 * maddenin metasında `tekrar` sayacı artırılır ve son görülme yazılır.
 * Böylece "aynı başarısızlık için sürekli yeni madde" oluşmaz.
 */
export async function addBacklogItem(
  d: SqlDriver,
  input: AddBacklogInput
): Promise<AddBacklogResult> {
  const now = input.now ?? Date.now();
  const istek = input.istek.trim();
  if (!istek) throw new Error('backlog: istek boş olamaz');
  const key = backlogKey(istek);

  // Aynı anahtar var mı? Tüm backlog'u çekmek yerine arama yapıyoruz.
  // `meta` kayıt içeriğinin parçasıdır: tekrar sayısı/tarihi de yeni bir
  // sürüm olarak yazılır; doğrudan SQL ile history/version atlanmaz.
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = await findBacklogByKey(d, key);
    if (!existing) break;
    const updated = await updateBacklogMetadata(
      d,
      existing.record.id,
      (meta) => {
        meta.tekrar = (Number(meta.tekrar) || 1) + 1;
        meta.sonGorulme = now;
        return meta;
      },
      'backlog.repeat',
      now,
      key
    );
    if (updated) return { item: updated, merged: true };
    if (attempt === 2) throw new Error('backlog: eşzamanlı güncelleme nedeniyle birleştirilemedi');
  }

  const lines: string[] = [];
  lines.push(`İSTEK: ${istek}`);
  if (input.ornek) lines.push(`ÖRNEK: ${input.ornek}`);
  if (input.neden) lines.push(`NEDEN: ${input.neden}`);
  if (input.eksik) lines.push(`EKSİK: ${input.eksik}`);

  const meta = {
    durum: 'acik' as BacklogStatus,
    key,
    ...(input.ilgili ? { ilgili: input.ilgili } : {}),
    olusturma: now,
  };

  const rec = await createRecord(d, {
    type: TYPE,
    title: istek.slice(0, 120),
    body: lines.join('\n'),
    meta: JSON.stringify(meta),
    now,
    source: 'backlog',
  });

  return { item: toItem(rec), merged: false };
}

/** Anahtar eşleşmesi: başlık üzerinden. (Küçük arşiv varsayımı.) */
async function findBacklogByKey(d: SqlDriver, key: string): Promise<BacklogItem | null> {
  const rows = await listRecords(d, { type: TYPE, limit: 200 });
  for (const r of rows) {
    if (backlogKey(r.title) === key) return toItem(r);
  }
  return null;
}

/**
 * Backlog-metasını kayıtların normal sürüm yolu üzerinden değiştirir.
 * Çakışmada güncel sürümü yeniden okuyup sınırlı sayıda dener; böylece
 * tekrar sayacı başka bir düzenlemeyi ezmez.
 */
async function updateBacklogMetadata(
  d: SqlDriver,
  id: string,
  change: (meta: Record<string, any>) => Record<string, any>,
  source: string,
  now: number,
  expectedKey?: string
): Promise<BacklogItem | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const rec = await getRecord(d, id);
    if (!rec || rec.type !== TYPE || rec.deletedAt != null) return null;
    if (expectedKey && backlogKey(rec.title) !== expectedKey) return null;

    const nextMeta = JSON.stringify(change(parseMeta(rec.meta)));
    if (nextMeta === rec.meta) return toItem(rec);

    const result = await updateRecord(d, id, { meta: nextMeta }, rec.version, source, now);
    if (result.ok && result.record) return toItem(result.record);
    if (result.reason !== 'conflict') return null;
  }
  return null;
}

export interface ListBacklogOptions {
  /** 'acik' | 'planlandi' | 'kapandi' | 'hepsi' */
  durum?: BacklogStatus | 'hepsi';
  limit?: number;
  query?: string;
}

export async function listBacklog(
  d: SqlDriver,
  opts: ListBacklogOptions = {}
): Promise<BacklogItem[]> {
  const limit = Math.max(1, Math.min(opts.limit ?? 30, 100));
  let rows: YankiRecord[];
  if (opts.query?.trim()) {
    rows = (await searchRecords(d, opts.query.trim(), limit)).filter((r) => r.type === TYPE);
  } else {
    rows = await listRecords(d, { type: TYPE, limit });
  }
  const items = rows.map(toItem);
  const durum = opts.durum ?? 'acik';
  return durum === 'hepsi' ? items : items.filter((i) => i.durum === durum);
}

export async function getBacklogItem(d: SqlDriver, id: string): Promise<BacklogItem | null> {
  const rec = await getRecord(d, id);
  if (!rec || rec.type !== TYPE) return null;
  return toItem(rec);
}

/** Maddeyi durum değiştirir (AI değil, kullanıcı kararı). */
export async function setBacklogStatus(
  d: SqlDriver,
  id: string,
  durum: BacklogStatus,
  now = Date.now()
): Promise<boolean> {
  if (!['acik', 'planlandi', 'kapandi'].includes(durum)) return false;
  return !!(await updateBacklogMetadata(
    d,
    id,
    (meta) => ({ ...meta, durum }),
    'backlog.status',
    now
  ));
}

/* ------------------------------------------------------------ konuşma --- */

/**
 * Backlog'u sesli/metin konuşma için KISA metne çevirir. En fazla `limit`
 * madde — telefonla dinlerken 30 madde okunmaz.
 */
export async function spokenBacklog(
  d: SqlDriver,
  opts: { durum?: BacklogStatus | 'hepsi'; limit?: number } = {}
): Promise<string> {
  const items = await listBacklog(d, {
    durum: opts.durum ?? 'acik',
    limit: opts.limit ?? 5,
  });
  if (!items.length) {
    return 'Geliştirme listemde açık madde yok.';
  }
  const lines = items.map((i, idx) => `${idx + 1}. ${i.istek}`);
  const total = (await listBacklog(d, { durum: 'acik', limit: 100 })).length;
  const tail = total > items.length ? `\nToplam ${total} açık madde var.` : '';
  return `Geliştirme listemde şunlar var:\n${lines.join('\n')}${tail}`;
}

/* ------------------------------------- "bu yetenek var mı" denetimi --- */

/**
 * AI'ın backlog'da yazan bir şeyi "yapabiliyorum" sanmasını engeller.
 *
 * Neden: model, prompt'ta gördüğü her şeyi yapabileceğini varsayabilir.
 * Backlog içeriği SADECE bağlam olarak verilir; burada sabit bir yetenek
 * listesiyle karşılaştırılır.
 */
export const KNOWN_CAPABILITIES: string[] = [
  'kayıt oluşturma',
  'kayıt okuma',
  'kayıt arama',
  'kayıt güncelleme',
  'kayıt sürüm geçmişi',
  'kayıt geri alma',
  'hatırlatıcı',
  'web araması',
  'araştırma',
  'geliştirme listesi',
];

export function isKnownCapability(thing: string): boolean {
  const t = thing.toLocaleLowerCase('tr-TR');
  return KNOWN_CAPABILITIES.some((c) => t.includes(c));
}

/* ---------------------------------- desteklenmeyen işlemden madde üret --- */

/**
 * Somut bir istek DESTEKLENMEDİĞİ için başarısız olduğunda backlog'a yazar.
 *
 * DİKKAT: Bu fonksiyon her başarısız sohbet için çağrılmamalı. Yalnız
 * "kullanıcı somut bir işlem istedi, araç yoktu" durumunda çağrılır
 * (bkz. lib/agent.ts → recordUnsupported).
 */
export async function recordUnsupported(
  d: SqlDriver,
  input: {
    istek: string;
    ornek?: string;
    neden: string;
    eksik: string;
    ilgili?: string;
    now?: number;
  }
): Promise<AddBacklogResult> {
  return addBacklogItem(d, input);
}
