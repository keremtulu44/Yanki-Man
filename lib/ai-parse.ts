/**
 * Yankı — model çıktısı ayrıştırma (SAF, mobil bağımsız)
 *
 * NEDEN AYRI DOSYA?
 * Bu fonksiyonlar `lib/agent.ts` içinde olsaydı, onları test etmek için
 * `apiwrapper` → `metrics` → `storage` → `expo-sqlite` → `react-native`
 * zinciri yüklenirdi. Test ortamı mobil modül yükleyemez.
 *
 * Burada tutulan her şey SAF: import yok, yan etki yok, tek başına test
 * edilebilir. `agent.ts` bunları yeniden dışa aktarır (API değişmez).
 */

/* ------------------------------------------------------------- şema --- */

export interface ActionProposal {
  action: string;
  params: Record<string, unknown>;
  /** Modele göre kullanıcıya söylenecek kısa cümle */
  say?: string;
}

/* ------------------------------------------------------- JSON ayrıştırma --- */

/**
 * `start` konumundaki `{` ile eşleşen `}` konumunu döndürür; yoksa -1.
 * Dize içindeki parantezler (kaçışlı) sayılmaz.
 */
function firstBalancedObject(text: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

/**
 * Model yanıtından `{action, params, say}` çıkarır.
 *
 * GEÇERSİZ → `null`. Kod bloğu, ön söz, sonda açıklama toleranslı.
 * Birden fazla JSON nesnesi varsa YALNIZ ilki denenir; kalan yok sayılır
 * (modelin "bir de şunu yap" zinciri kabul edilmez).
 */
export function parseActionJson(raw: string): ActionProposal | null {
  if (!raw) return null;
  let text = String(raw).trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  // İLK dengeli { ... } bloğunu al. "İlk { ile son }" YETMİYOR: model iki
  // nesne yazarsa ("{...} {...}") aradaki çöp JSON'u bozar. Parantez sayarak
  // ilk kapanan bloğu buluyoruz; kalan metin yok sayılır (zincir yok).
  const first = text.indexOf('{');
  if (first < 0) return null;
  const end = firstBalancedObject(text, first);
  if (end < 0) return null;
  let obj: any;
  try {
    obj = JSON.parse(text.slice(first, end + 1));
  } catch {
    return null;
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;

  const actionKeys = ['action', 'tool', 'name'].filter((key) => Object.prototype.hasOwnProperty.call(obj, key));
  const paramKeys = ['params', 'arguments', 'args', 'input'].filter((key) => Object.prototype.hasOwnProperty.call(obj, key));
  const sayKeys = ['say', 'message', 'reply'].filter((key) => Object.prototype.hasOwnProperty.call(obj, key));
  const allowed = new Set(['action', 'tool', 'name', 'params', 'arguments', 'args', 'input', 'say', 'message', 'reply']);
  if (actionKeys.length !== 1 || paramKeys.length > 1 || sayKeys.length > 1 || Object.keys(obj).some((key) => !allowed.has(key))) return null;
  if (typeof obj[actionKeys[0]] !== 'string') return null;
  const action = obj[actionKeys[0]].trim();
  if (!action) return null;

  let params: Record<string, unknown> = {};
  if (paramKeys.length) {
    const p = obj[paramKeys[0]];
    if (p && typeof p === 'object' && !Array.isArray(p)) {
      params = p as Record<string, unknown>;
    } else if (typeof p === 'string') {
      // Model bazen params'ı JSON dizesi olarak verir.
      try {
        const parsed = JSON.parse(p);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
        params = parsed as Record<string, unknown>;
      } catch {
        return null;
      }
    } else return null;
  }

  const say = obj.say ?? obj.message ?? obj.reply;
  return {
    action,
    params,
    say: typeof say === 'string' && say.trim() ? say.trim().slice(0, 300) : undefined,
  };
}

/* ------------------------------------------------ yerel ön sınıflandırma --- */

const RECORD_NOUNS = [
  'kayıt', 'kaydi', 'kaydı', 'kayıtlar', 'kayitlar', 'not', 'notlar', 'notu',
  'görev', 'gorev', 'proje', 'backlog', 'liste', 'maddeler', 'madde',
  'geliştirme listesi', 'gelistirme listesi', 'yapılacaklar', 'yapilacaklar',
];
const RECORD_VERBS = [
  'ekle', 'oluştur', 'olustur', 'kaydet', 'yaz', 'güncelle', 'guncelle',
  'değiştir', 'degistir', 'düzelt', 'duzelt', 'sil', 'göster', 'goster',
  'bul', 'ara', 'oku', 'listele', 'aç', 'ac', 'getir', 'geri al', 'geri dön',
  'geri don', 'ne var', 'kaç tane', 'kac tane',
  'değişiklik', 'degisiklik', 'onayla', 'uygula',
  'tamamla', 'tamamlandı', 'tamamlandi', 'bitir', 'bitti', 'işaretle', 'isaretle', 'yeniden aç', 'yeniden ac',
];

/**
 * Ucuz ön sinyal: bu metin bir kayıt işlemi isteyebilir mi?
 *
 * Neden önemli: her mesaj için model çağırmak kota/gizlilik açısından
 * savurganlık. Yalnız kayıt sözcükleri geçtiğinde araç yolunu deniyoruz;
 * aksi halde normal sohbet. Yanlış pozitif zararsız (bir okuma denemesi daha),
 * yanlış negatif ise "anlamadı" demek — bu yüzden sinyaller geniş tutuldu.
 */
export function looksLikeAction(text: string): boolean {
  const t = text.toLocaleLowerCase('tr-TR');
  const hasNoun = RECORD_NOUNS.some((w) => t.includes(w));
  const hasVerb = RECORD_VERBS.some((w) => t.includes(w));
  return hasNoun && hasVerb;
}

/* ------------------------------------------------ metin normalizasyonu --- */

const TR_FOLD: Record<string, string> = {
  ş: 's', ı: 'i', ğ: 'g', ç: 'c', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u',
};

/** Türkçe duyarlı, anahtar üretmek için kararlı normalizasyon. */
export function normalizeKey(s: string, maxLen = 70): string {
  return s
    .toLocaleLowerCase('tr-TR')
    .replace(/İ/g, 'i')
    .replace(/[şığçöüâîû]/g, (c) => TR_FOLD[c] ?? c)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, maxLen);
}

/* --------------------------------------- TTS yankı koruması (saf) --- */

/**
 * TTS kendi sesini mikrofondan duyabilir. Söylenen onay metnini deterministik
 * bir imzaya çevirip "son konuşulan onay cümlesi" ile karşılaştırırız.
 */
export function normalizeForEcho(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/İ/g, 'i')
    .replace(/[^a-z0-9çğıöşü ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** 2 harften kısa sözcükleri at ("da", "ve", "bir" gürültüsü). */
function skipShort(words: string[]): string[] {
  return words.filter((w) => w.length >= 3);
}

/**
 * Tanınan metin, TTS'in az önce okuduğu metnin (neredeyse) aynısı mı?
 * %80+ kelime örtüşmesi → yankı sayılır, komut olarak İŞLENMEZ.
 */
export function isEcho(heard: string, lastSpoken: string): boolean {
  const a = normalizeForEcho(heard);
  const b = normalizeForEcho(lastSpoken);
  if (!a || !b) return false;
  if (a === b) return true;

  const heardWords = a.split(' ').filter(Boolean);
  const spokenWords = b.split(' ').filter(Boolean);

  // Kısa bir onay kelimesi TTS metninin içinde aynen geçiyorsa kaynağı
  // ayırt edemeyiz; güvenli tarafta kalıp yankı say. Bu yüzden onay istemi
  // de kabul edilecek kelimeleri sesli olarak söylememelidir.
  if (heardWords.length > 0 && heardWords.length <= 4) {
    for (let start = 0; start <= spokenWords.length - heardWords.length; start++) {
      if (heardWords.every((word, index) => spokenWords[start + index] === word)) return true;
    }
  }

  const wa = skipShort(heardWords);
  const wb = new Set(skipShort(spokenWords));
  if (wa.length < 3 || wb.size === 0) return false;

  let hit = 0;
  for (const w of wa) if (wb.has(w)) hit++;
  return hit / wa.length >= 0.8;
}

/* ------------------------------------------------ sesli yanıt sınıfı --- */

export type VoiceIntent = 'approve' | 'reject' | 'again' | 'none';

/**
 * Kısa sesli yanıtı sınıflandırır.
 *
 * DİKKAT: "evet" tek başına onaydır ama ÇALIŞTIRMAZ — önce kayıt değişikliği
 * kontrolünden geçer (bkz. lib/approval.ts → resolveVoiceApproval).
 */
export function classifyVoiceReply(text: string): VoiceIntent {
  const t = text
    .toLocaleLowerCase('tr-TR')
    .replace(/[.,!?;:'\"“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t) return 'none';

  const APPROVE = ['evet', 'onayla', 'uygula', 'tamam', 'olur', 'yap', 'kabul', 'onay'];
  const REJECT = ['vazgeç', 'vazgec', 'iptal', 'hayır', 'hayir', 'olmasın', 'olmaz', 'yok', 'boşver', 'bosver', 'gerek yok'];
  const AGAIN = ['tekrar', 'bir daha', 'anlamadım', 'anlamadim', 'yine', 'ne dedin', 'tekrar söyle'];

  // Güvenli yaklaşım: yalnız bilinen ifadenin kendisi onaydır. Önek eşleşmesi
  // "evet deme", "tamam ama yapma" ve benzeri çelişkili/çekinceli sözleri
  // yanlışlıkla yazma iznine çevirebilirdi.
  if (APPROVE.includes(t)) return 'approve';
  if (REJECT.includes(t)) return 'reject';
  if (AGAIN.includes(t)) return 'again';
  return 'none';
}
