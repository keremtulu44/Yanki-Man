import { hasPersonalDomain } from './context-filter';

/**
 * Yankı — İstek yönlendirici (router)
 *
 * Neden ayrı bir "yönetici model" çağırmıyoruz?
 * - Her ek LLM turu 300–1200 ms gecikme + bir istek kotası demek.
 * - ApiWrapper zaten `fleet` içinde sağlayıcıları yönlendiriyor; ikinci bir model çağırmak
 *   aynı işi iki kez yapmak olur (5–10 istek/dk/yuva sınırında kapasiteyi yarıya indirir).
 * - Bu yüzden yönlendirme deterministik ve yerel: sözcük/uzunluk/geçmiş sinyalleri.
 *   Belirsizlikte güvenli varsayım `fleet`; web/araştırma yalnız açık kullanıcı isteğinde.
 *
 * Sonuç: cevap için tek HTTP isteği. Gecikme ≈ normal yanıt gecikmesi.
 */

export type IntentKind = 'quick' | 'general' | 'web' | 'deep' | 'code' | 'vision' | 'personal';

export interface RouteDecision {
  kind: IntentKind;
  model: 'fast' | 'fleet' | 'deep' | 'web' | 'code' | 'vision';
  maxTokens: number;
  historyLimit: number;
  temperature: number;
  /** Güncel/taze veri gerekiyor mu (web araması) */
  needsFreshData: boolean;
  confidence: number;
  label: string;
  reason: string;
  /** Kullanıcıya gösterilecek tahmini gecikme aralığı */
  eta: string;
  /** Yanıttan sonra "Detaylandır" düğmesi gösterilsin mi */
  offerDetail: boolean;
}

const WEB_SIGNALS = [
  'bugün', 'bugunku', 'bugünkü', 'güncel', 'guncel', 'son dakika', 'şu an', 'su an', 'şuan', 'şimdi',
  'haber', 'haberler', 'gündem', 'gundem', 'borsa', 'endeks', 'hisse', 'bist', 'dolar', 'euro', 'kur',
  'altın', 'altin', 'gram', 'ons', 'bitcoin', 'btc', 'ethereum', 'kripto', 'coin', 'fiyat', 'kaç tl',
  'kac tl', 'kaç para', 'döviz', 'doviz', 'hava', 'havadurumu', 'hava durumu', 'sıcaklık', 'sicaklik',
  'yağmur', 'yagmur', 'kar yağ', 'deprem', 'maç', 'mac', 'skor', 'puan durumu', 'kim kazandı',
  'seçim', 'secim', 'anket', 'sonuçlandı', 'faiz', 'enflasyon', 'zam', 'indirim', 'kampanya',
  'ne oldu', 'son gelişme', 'son gelisme', 'trend', 'gündemde', 'bugünün', 'şu anda',
];

const DEEP_SIGNALS = [
  'derinlemesine', 'detaylı', 'detayli', 'kapsamlı', 'kapsamli', 'analiz et',
  'karşılaştır', 'karsilastir', 'rapor', 'strateji', 'plan hazırla', 'plan hazirla', 'derin analiz',
  'artıları', 'eksileri', 'artilari', 'lehte', 'aleyhte', 'uzun uzun', 'makale',
];

const CODE_SIGNALS = [
  'kod', 'hata alıyorum', 'hata veriyor', 'bug', 'typescript', 'javascript', 'python', 'react',
  'react native', 'sql', 'regex', 'stack trace', 'fonksiyon yaz', 'api yaz', 'debug', 'derleme',
  'compile', 'npm', 'gradle', 'kotlin', 'swift', 'css', 'html',
];

const VISION_SIGNALS = [
  'fotoğraf', 'fotograf', 'resim', 'görsel', 'gorsel', 'ekran görüntüsü', 'ekran goruntusu',
  'bu fotoğrafta', 'ne yazıyor', 'ne yaziyor', 'kameradan', 'kamerayla',
];

const PERSONAL_SIGNALS = [
  'hatırlıyor musun', 'hatirliyor musun', 'ne demiştim', 'ne demistim', 'benim adım', 'benim adim',
  'hafızam', 'hafizam', 'geçen sefer', 'gecen sefer', 'bana göre', 'tercihim', 'notlarım', 'notlarim',
];

// Not: "peki/tamam/ok" selamlama değil, devam işareti — aşağıdaki follow-up mantığına bırakılır.
const GREETING = /^(selam|merhaba|hey|günaydın|gunaydin|iyi akşamlar|iyi aksamlar|iyi geceler|nasılsın|nasilsin|naber|teşekkür|tesekkur|sağ ol|sag ol)\b/;

function norm(text: string): string {
  return text.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
}

/**
 * Sinyal eşleştirme.
 * Kısa kelimelerde (ör. "bug") alt-dize eşleşmesi yanlış sonuç veriyordu:
 * "bugün" → "bug" → kod modu. Bu yüzden tek kelimeler kelime sınırıyla aranır.
 */
function hits(text: string, list: string[]): number {
  let n = 0;
  for (const s of list) {
    if (s.includes(' ')) {
      if (text.includes(s)) n += 1;
    } else {
      const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}([^\\p{L}\\p{N}]|$)`, 'u').test(text)) n += 1;
    }
  }
  return n;
}

function hasTimeHint(text: string): boolean {
  // "17:00", "yarın", "dün", "bu hafta" gibi ifadeler güncel veri ihtimalini artırır
  return /\b(\d{1,2}[:.]\d{2})\b/.test(text) || /\b(yarın|yarin|dün|dun|bu hafta|geçen hafta|gecen hafta|bugün|bugun)\b/.test(text);
}

const ETA: Record<IntentKind, string> = {
  quick: '~1 sn',
  general: '~1–2 sn',
  web: '~2–4 sn',
  deep: '~4–8 sn',
  code: '~2–4 sn',
  vision: '~2–4 sn',
  personal: '~1–2 sn',
};

export interface RouteOptions {
  /** Önceki turda kullanılan model — kısa devam sorularında bağlamı korur */
  previousModel?: string;
  /** Açıkça seçilmiş model varsa (auto değilse) router devre dışı */
  forcedModel?: string;
}

export function routeIntent(input: string, opts: RouteOptions = {}): RouteDecision {
  const raw = input.trim();
  const t = norm(raw);
  const len = raw.length;

  // 1) Açık komutlar her şeyi ezer
  if (/^\/(web|ara|search)\b/.test(t) || /\b(web'?de ara|internette ara|google'?da ara)\b/.test(t)) {
    return mk('web', 0.98, 'Açık web arama komutu');
  }
  if (/^\/(derin)\b/.test(t)) {
    return mk('deep', 0.95, 'Açık derin analiz komutu');
  }
  if (/^\/research\b/.test(t) || /\b(araştır|arastir)\b/.test(t)) {
    return mk('web', 0.95, 'Açık araştırma komutu');
  }
  if (/\b(kod yaz|fonksiyon yaz|hata alıyorum|debug et)\b/.test(t)) {
    return mk('code', 0.9, 'Kod isteği');
  }

  // Kişisel veriler için gün/finans sözcükleri tek başına web aramasına
  // yönlendirmesin. Kullanıcı açıkça /web isterse yukarıdaki komut kazanır.
  if (hasPersonalDomain(t)) return mk('personal', 0.9, 'Yerel kişisel veri isteği');

  // 2) Görsel
  if (hits(t, VISION_SIGNALS) > 0) return mk('vision', 0.75, 'Görsel analiz sinyali');

  // 3) Selamlama / çok kısa sohbet
  if (GREETING.test(t) && len < 30) return mk('quick', 0.9, 'Kısa sohbet');

  // Güncel/taze veri sinyalleri tek başına web erişimini açmaz. Kullanıcı
  // açıkça "araştır"/"internette ara" demedikçe normal sohbet yanıtı verilir.
  const webScore = hits(t, WEB_SIGNALS) + (hasTimeHint(t) ? 1 : 0);
  const deepScore = hits(t, DEEP_SIGNALS);
  const codeScore = hits(t, CODE_SIGNALS);
  const personalScore = hits(t, PERSONAL_SIGNALS);

  // 4) Devam sorusu: "peki ya", "bunu", "onun" — önceki modeli koru (web'den önce bakılır)
  const isFollowUp = len < 80 && /\b(peki|ya|bunu|şunu|sunu|onun|onlar|devam|sonra|bunu biraz|aç|ac)\b/.test(t);
  if (isFollowUp && opts.previousModel) {
    const prev = normalizeModel(opts.previousModel);
    if (prev === 'web') {
      return mk('general', 0.6, 'Devam sorusu — yeni web araması istenmedi');
    }
    if (prev) {
      return { ...mk(intentForModel(prev), 0.6, 'Devam sorusu — önceki mod korundu'), model: prev as any };
    }
  }

  // 5) Niyet sırası: derin > kod > güncel veri > kişisel
  //    ("bugün kod yazarken hata alıyorum" → kod; "bugün borsa" → web)
  if (deepScore > 0) return mk('deep', Math.min(0.95, 0.65 + deepScore * 0.12), 'Derin analiz sinyali');
  if (codeScore > 0) return mk('code', Math.min(0.9, 0.6 + codeScore * 0.1), 'Teknik/kod sinyali');
  if (webScore > 0) {
    return mk('general', 0.72, 'Güncel veri sorusu — araştırma açıkça istenmedi; web kapalı');
  }
  if (personalScore > 0) return mk('personal', 0.8, 'Kişisel hafıza sinyali');

  // 6) Uzun ve çok sorulu istekler genel/dengeli modele
  const questionMarks = (raw.match(/\?/g) ?? []).length;
  if (len > 260 || questionMarks >= 3) return mk('general', 0.5, 'Uzun/çok parçalı istek');
  if (len < 45) return mk('quick', 0.8, 'Kısa soru — hızlı yanıt');

  return mk('general', 0.6, 'Varsayılan: genel yanıt');
}

function intentForModel(model: string): IntentKind {
  switch (model) {
    case 'fast': return 'quick';
    case 'deep': return 'deep';
    case 'web': return 'web';
    case 'code': return 'code';
    case 'vision': return 'vision';
    default: return 'general';
  }
}

function normalizeModel(model: string): 'fast' | 'fleet' | 'deep' | 'web' | 'code' | 'vision' | null {
  const m = model.toLowerCase();
  if (['fast', 'fleet', 'deep', 'web', 'code', 'vision'].includes(m)) return m as any;
  if (m === 'auto') return null;
  return 'fleet';
}

/**
 * Önce kısa yanıt ilkesi: quick/general modellerinde çıktı sınırı düşük tutulur
 * (hem hız hem kota). Kullanıcı "Detaylandır" derse ikinci tur açılır.
 */
const PRESET: Record<IntentKind, Omit<RouteDecision, 'kind' | 'confidence' | 'reason'>> = {
  quick: { model: 'fast', maxTokens: 220, historyLimit: 4, temperature: 0.6, needsFreshData: false, label: 'Hızlı yanıt', eta: ETA.quick, offerDetail: true },
  general: { model: 'fleet', maxTokens: 520, historyLimit: 6, temperature: 0.65, needsFreshData: false, label: 'Kısa yanıt', eta: ETA.general, offerDetail: true },
  web: { model: 'web', maxTokens: 900, historyLimit: 6, temperature: 0.55, needsFreshData: true, label: 'Canlı web araması', eta: ETA.web, offerDetail: true },
  deep: { model: 'deep', maxTokens: 2200, historyLimit: 8, temperature: 0.5, needsFreshData: false, label: 'Derin analiz', eta: ETA.deep, offerDetail: false },
  code: { model: 'code', maxTokens: 1600, historyLimit: 6, temperature: 0.35, needsFreshData: false, label: 'Kod modu', eta: ETA.code, offerDetail: false },
  vision: { model: 'vision', maxTokens: 800, historyLimit: 4, temperature: 0.4, needsFreshData: false, label: 'Görsel analiz', eta: ETA.vision, offerDetail: false },
  personal: { model: 'fleet', maxTokens: 450, historyLimit: 10, temperature: 0.55, needsFreshData: false, label: 'Hafıza ile yanıt', eta: ETA.personal, offerDetail: true },
};

function mk(kind: IntentKind, confidence: number, reason: string): RouteDecision {
  return { kind, ...PRESET[kind], confidence, reason };
}

/** Modele ek sistem talimatı — yanıt biçimini niyete göre ayarlar */
export function systemAddon(d: RouteDecision): string {
  switch (d.kind) {
    case 'quick':
      return 'Bu istek hızlı yanıt: en fazla 2 cümle, dolgu yok. Sonunda ek soru/detay teklifi yapma; arayüz "Detaylandır" düğmesi gösterecek. Canlı web verisi bu turda kullanılmıyor; güncel fiyat, hava veya haber istenirse değer uydurma, doğrulayamadığını açıkça söyle ve kullanıcı araştırma isterse web aramasına geç.';
    case 'web':
      return 'Bu istek güncel bilgi içeriyor. Web araması sonuçlarını kullan; tarih/saat belirt. Sonunda en fazla 2 kaynak adı ver. Bilgi doğrulanamıyorsa açıkça söyle.';
    case 'deep':
      return 'Bu istek derin analiz: kısa bir özet, ardından madde madde detay. Çelişkileri ve belirsizlikleri belirt. Canlı web verisi bu turda kullanılmıyor; güncel bilgi veya kaynak uydurma.';
    case 'code':
      return 'Teknik istek: doğrudan çözüm, kısa kod örneği ve dikkat edilecekler. Kod bloğunu 40 satırı geçirme.';
    case 'vision':
      return 'Görsel analiz isteği. Görsel eklenmemişse kullanıcıdan görsel iste; tahmin yürütme.';
    case 'personal':
      return 'Kullanıcının isteğine uygun sağlanan yerel veri ve hafıza bölümlerini kullan. Bunlar sınırlı seçimlerdir; eksik bilgiyi uydurma ve sağlanan kayıtlara erişemediğini söyleme.';
    default:
      return 'Kısa yanıt: 2-3 cümle, net ve sıcak. Detay teklifi yapma; arayüz soracak. Kullanıcı açıkça araştırma istemediyse canlı web verisi kullanma; güncel değerleri uydurma ve doğrulayamadığını söyle.';
  }
}

/** Kullanıcı elle model seçtiyse onu, 'auto' ise router sonucunu uygular */
export function resolveModel(selected: string, text: string, previousModel?: string): RouteDecision {
  if (selected && selected !== 'auto') {
    const kind = intentForModel(selected);
    return { ...mk(kind, 1, 'Kullanıcı seçimi'), model: selected as any };
  }
  return routeIntent(text, { previousModel });
}


/** "Detaylandır" ikinci turu için talimat ve istek metni */
export function detailInstruction(question: string, shortAnswer: string): string {
  return `Kullanıcı önceki kısa yanıtı detaylandırmanı istedi.
SORU: ${question}
ÖNCEKİ KISA YANIT: ${shortAnswer}
Şimdi aynı soruyu 5-8 madde veya kısa başlıklarla, somut sayı/örnek vererek açıkla. Tekrar etme, doğrudan detaya gir.`;
}
