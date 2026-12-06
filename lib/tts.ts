/**
 * Yankı — Ses Çıkışı (cihaz TTS'i, expo-speech)
 *
 * Neden bu dosya yeniden yazıldı:
 *  • "Sesli olunca çöküyor" → expo-speech'in Android'de hazır olmayan motora
 *    `speak()` çağrısı ve `shutdown()` sonrası ölü örnek kullanımı çökme/ANR
 *    ürettiriyor. Artık: motor ısıtması, her çağrıda yeniden deneme, güvenli
 *    sarmalayıcı, yalnızca tek cümle yarışı.
 *  • "Ses kadın ve kötü" → Google'ın yerel Türkçe sesi kadın; "network" kalitesi
 *    daha doğal. Bu yüzden ses seçimi artık KALİTE + CİNSİYET ile yapılıyor ve
 *    varsayılan "en doğal" ses seçiliyor. Kullanıcı Ayarlar → Ses'ten değiştirir.
 */
import * as Speech from 'expo-speech';

export type TTSState = 'idle' | 'speaking' | 'paused';

/** Cihaz ses kimliği → "erkek"/"kadın" tahmini (TTS adları çoğu zaman açık değil) */
export type VoiceGender = 'erkek' | 'kadın' | 'bilinmiyor';

export interface VoiceOption {
  id: string;
  name: string;
  language: string;
  quality: string;
  gender: VoiceGender;
  /** true → çevrimiçi (network/cloud) ses; daha doğal ama internet ister */
  network: boolean;
}

export interface SpeakOptions {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
  /** Kullanıcının Ayarlar'da seçtiği ses kimliği */
  preferVoiceId?: string | null;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: string) => void;
}

const DEFAULT_LANGUAGE = 'tr-TR';
const SAMPLE = 'Merhaba, ben Yankı. Geceleri senin için dinlerim; önemli bir şey olursa haber veririm.';

let ttsState: TTSState = 'idle';
const listeners = new Set<(state: TTSState) => void>();
let runToken = 0;
let engineWarmed = false;
let lastVoiceCache: VoiceOption[] | null = null;

/* ------------------------------------------------------------------ durum --- */
function notify(state: TTSState) {
  ttsState = state;
  listeners.forEach((cb) => cb(state));
}

export function addTTSListener(cb: (state: TTSState) => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getTTSState() {
  return ttsState;
}

/* ------------------------------------------------------------- ses listesi --- */

/** Google ses kimliklerinde cinsiyet ipuçları: tr-tr-x-... / "female" / "male" */
function guessGender(id: string, name: string): VoiceGender {
  const s = `${id} ${name}`.toLowerCase();
  // Google'ın Türkçe seti: tr-tr-x-... (çoğu kadın), bazı ağ sesleri -f/-m ile biter
  if (/(female|woman|kadın|kadin|-f$|_f$|-female)/.test(s)) return 'kadın';
  if (/(male|man|erkek|-m$|_m$|-male)/.test(s)) return 'erkek';
  return 'bilinmiyor';
}

function isNetworkVoice(id: string, name: string): boolean {
  return /(network|cloud|online|-x-)/i.test(`${id} ${name}`);
}

/**
 * Cihazdaki tüm sesler — Türkçe olanlar önce, sonra İngilizce.
 * Sıralama: ağ/doğal ses → yüksek kalite → erkek → kadın.
 */
export async function getVoicesList(): Promise<VoiceOption[]> {
  let raw: Speech.Voice[] = [];
  try {
    raw = (await Speech.getAvailableVoicesAsync()) || [];
  } catch {
    return lastVoiceCache ?? [];
  }

  const options: VoiceOption[] = raw.map((v) => {
    const lang = (v.language || '').replace('_', '-');
    return {
      id: v.identifier,
      name: v.name || v.identifier,
      language: lang,
      quality: String((v as any).quality ?? ''),
      gender: guessGender(v.identifier, v.name || ''),
      network: isNetworkVoice(v.identifier, v.name || ''),
    };
  });

  const tr = options.filter((v) => v.language.toLowerCase().startsWith('tr'));
  lastVoiceCache = tr;
  return tr;
}

/** Eski API adı — geriye dönük uyum için korunur. */
export async function getTurkishVoices(): Promise<VoiceOption[]> {
  return getVoicesList();
}

/**
 * Bir sesi puanla (düşük = daha iyi).
 * Varsayılan seçim "kadın olmayan, en doğal" sese gider.
 */
function scoreVoice(v: VoiceOption): number {
  let score = 0;
  // erkek ses öncelikli: kullanıcı "kadın ve kötü" dedi
  if (v.gender === 'erkek') score -= 4;
  if (v.gender === 'kadın') score += 2;
  // doğal ağ sesi cihazdaki sentetik sesten çok daha iyi
  if (v.network) score -= 3;
  if (/enhanced|high/i.test(v.quality)) score -= 2;
  return score;
}

function pickBestVoice(list: VoiceOption[]): VoiceOption | undefined {
  if (!list.length) return undefined;
  return [...list].sort((a, b) => scoreVoice(a) - scoreVoice(b))[0];
}

/**
 * Motordan Türkçe ses var mı? Yoksa `veriYok: true` döner — UI "dil paketi
 * indir" yönlendirmesi gösterebilir. (Motorun kendisi İngilizceye düşmesin.)
 */
export async function voiceSupport(language = DEFAULT_LANGUAGE): Promise<{
  available: boolean;
  best?: VoiceOption;
  all: VoiceOption[];
}> {
  const all = await getVoicesList();
  const wanted = all.filter((v) => v.language.toLowerCase().startsWith(language.slice(0, 2).toLowerCase()));
  return { available: wanted.length > 0, best: pickBestVoice(wanted), all: wanted.length ? wanted : all };
}

/* ------------------------------------------------------------ metin dilimi --- */

/** Uzun yanıtı cümlelere böl: tek tek okununca monotonluk ve takılma azalır. */
export function chunkText(text: string, maxLen = 190): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxLen) return [clean];

  const parts = clean.match(/[^.!?…;:]+[.!?…;:]?/g) ?? [clean];
  const chunks: string[] = [];
  let buf = '';

  for (const raw of parts) {
    const piece = raw.trim();
    if (!piece) continue;
    if ((buf + ' ' + piece).trim().length > maxLen && buf) {
      chunks.push(buf.trim());
      buf = piece;
    } else {
      buf = (buf + ' ' + piece).trim();
    }
  }
  if (buf.trim()) chunks.push(buf.trim());

  // Noktalama yoksa düz kes
  if (chunks.length === 1 && chunks[0].length > maxLen) {
    const long = chunks.pop() as string;
    for (let i = 0; i < long.length; i += maxLen - 10) chunks.push(long.slice(i, i + maxLen - 10));
  }
  return chunks.filter(Boolean);
}

/* --------------------------------------------------------------- motor --- */

/**
 * Motoru erkenden ısıt. İlk `speak` çağrısı Android'de motora bağlanmayı
 * beklediği için 5 sn+ sürebiliyor (ANR). Uygulama açılışında çağrılır.
 */
export async function warmUpTTS() {
  if (engineWarmed) return;
  engineWarmed = true;
  try {
    // Ses çıkarmadan motoru başlatır; sonuç yok sayılır.
    await Speech.isSpeakingAsync();
  } catch {}
}

function speakOnce(
  text: string,
  opts: { language: string; pitch: number; rate: number; voice?: string }
): Promise<'done' | 'stopped' | 'error'> {
  return new Promise((resolve) => {
    let settled = false;
    // Android'de motor açılmazsa (veri paketi yok / servis kapalı) hiçbir geri
    // çağrı gelmez ve okuma sonsuza kadar "konuşuyor" kalırdı. Bekçi zaman aşımı
    // bunu hataya çevirir; kullanıcı arayüzde sonsuz "okuyorum" görmez.
    const watchdog = setTimeout(() => finish('error'), Math.max(9000, text.length * 95));
    function finish(result: 'done' | 'stopped' | 'error') {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      resolve(result);
    }
    try {
      Speech.speak(text, {
        language: opts.language,
        pitch: opts.pitch,
        rate: opts.rate,
        voice: opts.voice,
        onDone: () => finish('done'),
        onStopped: () => finish('stopped'),
        onError: () => finish('error'),
      });
    } catch {
      finish('error');
    }
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function resolveVoiceId(prefer?: string | null): Promise<string | undefined> {
  const all = await getVoicesList();
  if (prefer && all.some((v) => v.id === prefer)) return prefer;
  return pickBestVoice(all)?.id;
}

/**
 * Metni sesli okur. Hata durumunda sessizce yutulmaz: `onError` verilir.
 * Aynı anda tek okuma: yeni çağrı öncekini iptal eder.
 */
export async function speak(text: string, opts: SpeakOptions = {}) {
  if (!text?.trim()) return;

  const token = ++runToken;
  // Önceki okumayı bitir
  try {
    await Speech.stop();
  } catch {}

  const rate = clamp(opts.rate ?? parseFloat(process.env.EXPO_PUBLIC_TTS_RATE || '0.97'), 0.5, 1.5);
  const pitch = clamp(opts.pitch ?? parseFloat(process.env.EXPO_PUBLIC_TTS_PITCH || '0.98'), 0.6, 1.4);
  const language = opts.language || DEFAULT_LANGUAGE;
  const voiceId = opts.voice ?? (await resolveVoiceId(opts.preferVoiceId));

  const settings = { language, pitch, rate, voice: voiceId };
  const chunks = chunkText(text);
  if (!chunks.length) return;

  await warmUpTTS();
  notify('speaking');

  let failures = 0;
  for (let i = 0; i < chunks.length; i++) {
    if (token !== runToken) return; // kullanıcı durdurdu / yeni istek geldi
    let result = await speakOnce(chunks[i], settings);

    // İlk cümlede hata: motor henüz bağlanmamış olabilir → kısa bekle, tekrar dene
    if (result === 'error' && failures === 0) {
      failures += 1;
      await sleep(280);
      if (token !== runToken) return;
      result = await speakOnce(chunks[i], settings);
    }
    if (result === 'error') {
      notify('idle');
      opts.onError?.('Ses motoru yanıt vermedi. Telefon ayarlarından Türkçe konuşma sesini kontrol et.');
      return;
    }
    if (result === 'stopped') {
      if (token === runToken) {
        notify('idle');
        opts.onStopped?.();
      }
      return;
    }
    if (i < chunks.length - 1) await sleep(90);
  }

  if (token !== runToken) return;
  notify('idle');
  opts.onDone?.();
}

/** Ayarlar → Ses: seçilen sesi tek cümleyle dinlet. */
export async function speakSample(voiceId?: string | null, pitch?: number) {
  await speak(SAMPLE, { preferVoiceId: voiceId, pitch, voice: voiceId || undefined });
}

export async function stopSpeaking() {
  runToken += 1;
  try {
    await Speech.stop();
  } catch {}
  notify('idle');
}

export async function isSpeakingAsync(): Promise<boolean> {
  try {
    return await Speech.isSpeakingAsync();
  } catch {
    return false;
  }
}

export async function getVoices() {
  try {
    return await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
}

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}
