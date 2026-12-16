/**
 * Yankı — Android/iOS cihaz konuşma motoru. Aynı anda tek okuma.
 */
import * as Speech from 'expo-speech';
import { toSpeech } from './text';
import { chunkText } from './tts-chunks';
export { chunkText } from './tts-chunks';
import { getLocalTtsFallbackSettings, voiceNetworkStatus, LocalTtsSettings, validateVoiceId } from './tts-voice-core';
import { nativeTtsAvailable, nativeTtsEngines, nativeTtsSpeak, nativeTtsStop, nativeTtsVoices } from './tts-native';

export type TTSState = 'idle' | 'speaking' | 'paused';

/** Cihaz ses kimliği → "erkek"/"kadın" tahmini (TTS adları çoğu zaman açık değil) */
export type VoiceGender = 'erkek' | 'kadın' | 'bilinmiyor';

export interface VoiceOption {
  id: string;
  name: string;
  language: string;
  quality: string;
  gender: VoiceGender;
  /** Motorun bildirdiği bilgi; eski sürümler veya diğer platformlarda bilinmeyebilir. */
  networkStatus: 'local' | 'network' | 'unknown';
  engine?: string;
  engineLabel?: string;
  priority?: number;
}

export interface SpeakOptions {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
  /** Kullanıcının seçtiği cihaz sesi. */
  preferVoiceId?: string | null;
  /** Android’in seçili motorunun varsayılan sesini dene. */
  systemDefault?: boolean;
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
let lastLocalTtsError: string | null = null;
let cancelLocal: (() => void) | null = null;
// A delayed stop must not overtake a later speak/stop call.
let stopQueue: Promise<void> = Promise.resolve();
let pendingStopCount = 0;
function stopDeviceSpeech(): Promise<void> {
  pendingStopCount += 1;
  const operation = stopQueue.then(async () => { await Promise.all([nativeTtsStop().catch(() => {}), Speech.stop().catch(() => {})]); });
  stopQueue = operation.finally(() => { pendingStopCount = Math.max(0, pendingStopCount - 1); });
  return stopQueue;
}

async function stopPreviousSpeechBeforeSpeaking() {
  const stopAlreadyInFlight = pendingStopCount > 0;
  const speechWasActive = ttsState !== 'idle' || cancelLocal !== null;
  cancelLocal?.();
  if (stopAlreadyInFlight) {
    // A stop is already queued for the shared device engine; wait for it rather
    // than adding another stop that can delay the new utterance.
    await stopQueue;
  } else if (speechWasActive) {
    await stopDeviceSpeech();
  }
}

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


/**
 * Cihazdaki Türkçe sesler.
 *
 * Android'in TTS servisi soğuk açılışta bazen ilk sorguda boş liste döndürür.
 * Boş yanıtı "paket silinmiş" diye yorumlamayız: kısa aralıklarla yeniden
 * sorgularız, son sağlam listeyi boş yanıtla ezmeyiz ve aynı anda gelen
 * sorguları tek native çağrıda birleştiririz. Başarılı liste 60 sn önbellekte
 * tutulur; her TTS turunda motorları yeniden taramak yanıtı geciktirebilir.
 */
let voiceListRequest: Promise<VoiceOption[]> | null = null;
let lastVoiceCacheAt = 0;
const VOICE_LIST_CACHE_MS = 60_000;
const VOICE_LIST_RETRY_DELAYS = [0, 250, 650, 1200];

export async function getVoicesList(options: { forceRefresh?: boolean } = {}): Promise<VoiceOption[]> {
  if (voiceListRequest) return voiceListRequest;
  if (!options.forceRefresh && lastVoiceCache && Date.now() - lastVoiceCacheAt < VOICE_LIST_CACHE_MS) return lastVoiceCache;
  const request = (async () => {
    for (const delayMs of VOICE_LIST_RETRY_DELAYS) {
      if (delayMs) await sleep(delayMs);
      try {
        if (nativeTtsAvailable()) {
          const native = (await nativeTtsVoices()).filter((voice) => (voice.priority ?? 2) < 2 && /^tr(?:-|$)/i.test(voice.language));
          if (native.length) {
            const options = native.map((voice) => ({ ...voice, gender: guessGender(voice.id, voice.name) }));
            lastVoiceCache = options;
            lastVoiceCacheAt = Date.now();
            return options;
          }
          continue;
        }
        const raw = (await Speech.getAvailableVoicesAsync()) || [];
        const options: VoiceOption[] = raw.map((v) => {
          const lang = (v.language || '').replace(/_/g, '-');
          return {
            id: v.identifier,
            name: v.name || v.identifier,
            language: lang,
            quality: String((v as any).quality ?? ''),
            gender: guessGender(v.identifier, v.name || ''),
            networkStatus: voiceNetworkStatus(v.identifier, v.name || '', (v as typeof v & { requiresNetwork?: boolean }).requiresNetwork),
          };
        });
        const turkish = options.filter((v) => /^tr(?:-|$)/i.test(v.language));
        if (turkish.length > 0) {
          lastVoiceCache = turkish;
          lastVoiceCacheAt = Date.now();
          return turkish;
        }
      } catch {
        // Motor henüz ayağa kalkmamış olabilir; kısa aralıkla yeniden sorgula.
      }
    }
    // Keep the last good list only while the native priority engines are still
    // present. An uninstalled engine must not look ready from stale UI data.
    if (nativeTtsAvailable()) {
      const installed = await nativeTtsEngines();
      if (!installed.some((engine) => engine.priority < 2)) {
        lastVoiceCache = null;
        lastVoiceCacheAt = 0;
        return [];
      }
    }
    return lastVoiceCache ?? [];
  })();
  voiceListRequest = request;
  try {
    return await request;
  } finally {
    if (voiceListRequest === request) voiceListRequest = null;
  }
}

/** Eski API adı — geriye dönük uyum için korunur. */
export async function getTurkishVoices(): Promise<VoiceOption[]> {
  return getVoicesList({ forceRefresh: true });
}

/**
 * Bir sesi puanla (düşük = daha iyi).
 * Varsayılan seçim "kadın olmayan, en doğal" sese gider.
 */
function scoreVoice(v: VoiceOption): number {
  let score = (v.priority ?? 2) * 1000;
  // erkek ses öncelikli: kullanıcı "kadın ve kötü" dedi
  if (v.gender === 'erkek') score -= 4;
  if (v.gender === 'kadın') score += 2;
  // Ücretsiz/yerel kullanıma öncelik ver; motor bildirimi garanti değildir.
  if (v.networkStatus === 'local') score -= 100;
  else if (v.networkStatus === 'network') score += 100;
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

/* --------------------------------------------------------------- motor --- */

/**
 * Motoru erkenden ısıt. İlk `speak` çağrısı Android'de motora bağlanmayı
 * beklediği için 5 sn+ sürebiliyor (ANR). Uygulama açılışında çağrılır.
 */
export async function warmUpTTS() {
  if (engineWarmed) return;
  engineWarmed = true;
  try {
    // Ses çıkarmadan motoru başlat; Android TTS listesini de ilk konuşmadan
    // önce yükle. Boş/erken native yanıt retry + last-good-cache ile korunur.
    await Promise.all([Speech.isSpeakingAsync(), getVoicesList()]);
  } catch {
    // İlk sesli yanıtta tekrar denenecek; uygulama açılışı başarısız olmaz.
    engineWarmed = false;
  }
}

function speakOnce(
  text: string,
  opts: LocalTtsSettings
): Promise<'done' | 'stopped' | 'error'> {
  return new Promise((resolve) => {
    let settled = false;
    lastLocalTtsError = null;
    // Android'de motor açılmazsa (veri paketi yok / servis kapalı) hiçbir geri
    // çağrı gelmez ve okuma sonsuza kadar "konuşuyor" kalırdı. Bekçi zaman aşımı
    // bunu hataya çevirir; kullanıcı arayüzde sonsuz "okuyorum" görmez.
    const watchdog = setTimeout(() => {
      lastLocalTtsError = 'Android konuşma motorundan zamanında tamamlanma yanıtı gelmedi.';
      finish('error');
    }, Math.max(9000, text.length * 95));
    function finish(result: 'done' | 'stopped' | 'error') {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      if (cancelLocal === cancel) cancelLocal = null;
      resolve(result);
    }
    const cancel = () => finish('stopped');
    cancelLocal = cancel;
    try {
      if (nativeTtsAvailable()) {
        nativeTtsSpeak(text, opts).then((result) => {
          if (result === 'done') finish('done');
          else if (result === 'stopped') finish('stopped');
          else { lastLocalTtsError = result.startsWith('error:') ? result.slice(6) : 'Android TTS motoru tamamlanma yanıtı vermedi.'; finish('error'); }
        }).catch((error: any) => {
          lastLocalTtsError = error?.message || 'Android TTS köprüsü yanıt vermedi.';
          finish('error');
        });
        return;
      }
      Speech.speak(text, {
        language: opts.language,
        pitch: opts.pitch,
        rate: opts.rate,
        voice: opts.voice,
        onDone: () => finish('done'),
        onStopped: () => finish('stopped'),
        onError: (error: any) => {
          if (settled) return;
          const detail = [error?.code, error?.message].filter(Boolean).join(': ');
          lastLocalTtsError = detail || 'Android konuşma motoru hata callback’i döndürdü.';
          finish('error');
        },
      });
    } catch (error: any) {
      lastLocalTtsError = error?.message || 'Android konuşma isteği başlatılamadı.';
      finish('error');
    }
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function resolveVoiceId(voices: VoiceOption[], prefer?: string | null, explicit?: string, offlineFirst = false): string | undefined {
  // Saved IDs can become stale after a Google TTS update or package refresh.
  // Only pass an ID currently reported by Android; otherwise let Android pick
  // its configured tr-TR default instead of failing the entire utterance.
  const requested = explicit || prefer;
  const valid = validateVoiceId(voices.map((voice) => voice.id), requested);
  if (valid) return valid;
  return pickBestVoice(offlineFirst ? voices.filter((voice) => voice.networkStatus !== 'network') : voices)?.id;
}

/**
 * Metni sesli okur. Hata durumunda sessizce yutulmaz: `onError` verilir.
 * Aynı anda tek okuma: yeni çağrı öncekini iptal eder.
 */
export async function speak(text: string, opts: SpeakOptions = {}): Promise<boolean> {
  text = toSpeech(text || '');
  if (!text) return false;

  const token = ++runToken;
  // Durdurulmamış bir TTS varsa kapat; motor zaten boşsa native stop çağrıları
  // ek gecikme yaratmasın. Bekleyen bir stop varsa yenisi onun arkasını bekler.
  await stopPreviousSpeechBeforeSpeaking();
  if (token !== runToken) return false;

  const rate = clamp(opts.rate ?? parseFloat(process.env.EXPO_PUBLIC_TTS_RATE || '0.97'), 0.5, 1.5);
  const pitch = clamp(opts.pitch ?? parseFloat(process.env.EXPO_PUBLIC_TTS_PITCH || '0.88'), 0.6, 1.4);
  const language = opts.language || DEFAULT_LANGUAGE;
  const localVoice = opts.voice;
  const localPreference = opts.preferVoiceId;
  if (token !== runToken) return false;
  notify('speaking');

  const availableLocalVoices = await getVoicesList();
  const selectedLocalVoice = opts.systemDefault ? undefined : resolveVoiceId(availableLocalVoices, localPreference, localVoice, true);
  const selectedOption = availableLocalVoices.find((voice) => voice.id === selectedLocalVoice);
  const localSettings = { language, pitch, rate, voice: selectedLocalVoice, engine: selectedOption?.engine, systemDefault: opts.systemDefault === true };
  if (token !== runToken) return false;
  await warmUpTTS();
  if (token !== runToken) return false;

  const chunks = chunkText(text);
  for (let i = 0; i < chunks.length; i++) {
    if (token !== runToken) return false;
    let result = await speakOnce(chunks[i], localSettings);
    // Seçili Google voice ID güncel görünse bile motor o ID'yi reddedebilir.
    // Önce Android'in kendi tr-TR varsayılanına dön; ID listesi bozuk olsa da
    // kurulu varsayılan sesle konuşma şansı kalsın.
    if (result === 'error') {
      if (token !== runToken) return false;
      // A watchdog error may leave the engine speaking; stop before retry.
      await stopDeviceSpeech();
      if (token !== runToken) return false;
      for (const fallbackSettings of getLocalTtsFallbackSettings(localSettings)) {
        await sleep(280);
        if (token !== runToken) return false;
        result = await speakOnce(chunks[i], fallbackSettings);
        if (result !== 'error') break;
      }
    }
    if (result === 'error') {
      notify('idle');
      const detail = lastLocalTtsError ? ` Ayrıntı: ${lastLocalTtsError}` : '';
      opts.onError?.(`Android konuşma motoru örneği başlatamadı. Türkçe TTS motoru ve medya sesini kontrol et.${detail}`);
      return false;
    }
    if (result === 'stopped') {
      if (token === runToken) {
        notify('idle');
        opts.onStopped?.();
      }
      return false;
    }
    if (i < chunks.length - 1) await sleep(90);
  }

  if (token !== runToken) return false;
  notify('idle');
  opts.onDone?.();
  return true;
}

/** Ayarlar → Ses: seçilen sesi tek cümleyle dinlet. */
export async function speakSample(
  voiceId?: string | null,
  pitch?: number,
  onError?: (message: string) => void,
  systemDefault = false,
): Promise<boolean> {
  return speak(SAMPLE, { preferVoiceId: voiceId, pitch, voice: voiceId || undefined, onError, systemDefault });
}

export async function stopSpeaking() {
  const token = ++runToken;
  cancelLocal?.();
  if (pendingStopCount > 0) await stopQueue;
  else await stopDeviceSpeech();
  if (token === runToken) notify('idle');
}

export async function isSpeakingAsync(): Promise<boolean> {
  try { return nativeTtsAvailable() ? ttsState === 'speaking' : await Speech.isSpeakingAsync(); } catch { return false; }
}

/** UI readiness: package exists is not a guarantee that Turkish voice data is installed. */
export async function getTtsEngines() { return nativeTtsEngines(); }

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
