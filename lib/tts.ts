/**
 * Yankı — Azure Neural TTS first, with an Expo Speech local fallback.
 * Azure keys remain in SecureStore; if credentials/network/playback fail, the
 * answer continues through the device speech engine. One playback at a time.
 */
import * as Speech from 'expo-speech';
import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
import { Platform } from 'react-native';
import { getLocalTtsFallbackSettings, LocalTtsSettings, validateVoiceId } from './tts-voice-core';
import {
  deleteAzureSpeechFile,
  getAzureTtsConfig,
  isAzureTtsConfigured,
  synthesizeAzureSpeech,
  AZURE_TTS_VOICES,
} from './azure-tts';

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
  /** Kullanıcının seçtiği cihaz sesi; bu seçim Azure Neural’ı devre dışı bırakır. */
  preferVoiceId?: string | null;
  /** Azure örnek dinlemesinde anlık Neural voice override */
  azureVoice?: string;
  /** Azure’ı açıkça devre dışı bırakıp cihaz TTS’ini kullan */
  useAzure?: boolean;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: string) => void;
  /** Informational fallback notice; the answer may still finish successfully. */
  onNotice?: (message: string) => void;
}

const DEFAULT_LANGUAGE = 'tr-TR';
const SAMPLE = 'Merhaba, ben Yankı. Geceleri senin için dinlerim; önemli bir şey olursa haber veririm.';

let ttsState: TTSState = 'idle';
const listeners = new Set<(state: TTSState) => void>();
let runToken = 0;
let engineWarmed = false;
let lastVoiceCache: VoiceOption[] | null = null;
let lastLocalTtsError: string | null = null;
let activeAzureSound: Audio.Sound | null = null;
let activeAzureAbort: AbortController | null = null;
let activeAzureUri: string | null = null;
let cancelAzurePlayback: (() => void) | null = null;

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
 * Cihazdaki Türkçe sesler.
 *
 * Android'in TTS servisi soğuk açılışta bazen ilk sorguda boş liste döndürür.
 * Boş yanıtı "paket silinmiş" diye yorumlamayız: kısa aralıklarla yeniden
 * sorgularız, son sağlam listeyi boş yanıtla ezmeyiz ve aynı anda gelen
 * sorguları tek native çağrıda birleştiririz.
 */
let voiceListRequest: Promise<VoiceOption[]> | null = null;
const VOICE_LIST_RETRY_DELAYS = [0, 250, 650, 1200];

export async function getVoicesList(): Promise<VoiceOption[]> {
  if (voiceListRequest) return voiceListRequest;
  const request = (async () => {
    for (const delayMs of VOICE_LIST_RETRY_DELAYS) {
      if (delayMs) await sleep(delayMs);
      try {
        const raw = (await Speech.getAvailableVoicesAsync()) || [];
        const options: VoiceOption[] = raw.map((v) => {
          const lang = (v.language || '').replace(/_/g, '-');
          return {
            id: v.identifier,
            name: v.name || v.identifier,
            language: lang,
            quality: String((v as any).quality ?? ''),
            gender: guessGender(v.identifier, v.name || ''),
            network: isNetworkVoice(v.identifier, v.name || ''),
          };
        });
        const turkish = options.filter((v) => /^tr(?:-|$)/i.test(v.language));
        if (turkish.length > 0) {
          lastVoiceCache = turkish;
          return turkish;
        }
      } catch {
        // Motor henüz ayağa kalkmamış olabilir; kısa aralıkla yeniden sorgula.
      }
    }
    // Son sağlam listeyi boş sonuçla asla değiştirme.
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
        onError: (error: any) => {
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

function resolveVoiceId(voices: VoiceOption[], prefer?: string | null, explicit?: string): string | undefined {
  // Saved IDs can become stale after a Google TTS update or package refresh.
  // Only pass an ID currently reported by Android; otherwise let Android pick
  // its configured tr-TR default instead of failing the entire utterance.
  const requested = explicit || prefer;
  const valid = validateVoiceId(voices.map((voice) => voice.id), requested);
  if (valid) return valid;
  return pickBestVoice(voices)?.id;
}

async function stopAzurePlayback() {
  activeAzureAbort?.abort();
  activeAzureAbort = null;
  cancelAzurePlayback?.();
  cancelAzurePlayback = null;
  const sound = activeAzureSound;
  if (sound) {
    try {
      await sound.stopAsync();
    } catch {}
  }
}

async function speakAzureChunk(
  text: string,
  token: number,
  rate: number,
  pitch: number,
  voiceOverride?: string | null,
): Promise<'done' | 'stopped'> {
  const config = await getAzureTtsConfig();
  if (!isAzureTtsConfigured(config)) throw new Error('Azure Speech anahtarı veya bölgesi eksik.');
  if (voiceOverride && AZURE_TTS_VOICES.some((voice) => voice.id === voiceOverride)) {
    config.voice = voiceOverride;
  }
  const controller = new AbortController();
  activeAzureAbort = controller;
  const uri = await synthesizeAzureSpeech(text, config, controller.signal, { rate, pitch });
  activeAzureUri = uri;
  if (token !== runToken) {
    await deleteAzureSpeechFile(uri);
    activeAzureUri = null;
    return 'stopped';
  }

  const sound = new Audio.Sound();
  activeAzureSound = sound;
  await Audio.setAudioModeAsync({
    allowsRecordingIOS: false,
    interruptionModeIOS: InterruptionModeIOS.DoNotMix,
    playsInSilentModeIOS: true,
    staysActiveInBackground: Platform.OS === 'android',
    interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
    shouldDuckAndroid: true,
    playThroughEarpieceAndroid: false,
  });

  let result: 'done' | 'stopped' | 'error' = 'error';
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const finished = new Promise<'done' | 'stopped' | 'error'>((resolve) => {
      let settled = false;
      const finish = (value: 'done' | 'stopped' | 'error') => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        resolve(value);
      };
      cancelAzurePlayback = () => finish('stopped');
      sound.setOnPlaybackStatusUpdate((status) => {
        if (status.isLoaded && status.didJustFinish) finish('done');
        else if (!status.isLoaded && status.error) finish('error');
      });
      timer = setTimeout(() => finish('error'), Math.max(12_000, text.length * 100));
    });
    await sound.loadAsync({ uri }, { shouldPlay: true });
    result = await finished;
  } finally {
    if (timer) clearTimeout(timer);
    sound.setOnPlaybackStatusUpdate(null);
    try {
      await sound.unloadAsync();
    } catch {}
    if (activeAzureSound === sound) activeAzureSound = null;
    if (activeAzureAbort === controller) activeAzureAbort = null;
    if (activeAzureUri === uri) activeAzureUri = null;
    cancelAzurePlayback = null;
    await deleteAzureSpeechFile(uri);
  }
  if (result === 'error') throw new Error('Azure Speech ses dosyası oynatılamadı.');
  return result;
}

/**
 * Metni sesli okur. Hata durumunda sessizce yutulmaz: `onError` verilir.
 * Aynı anda tek okuma: yeni çağrı öncekini iptal eder.
 */
export async function speak(text: string, opts: SpeakOptions = {}): Promise<boolean> {
  if (!text?.trim()) return false;

  const token = ++runToken;
  // Önceki okumayı bitir (Azure oynatımı, ağ isteği ve yerel TTS birlikte).
  await stopAzurePlayback();
  try {
    await Speech.stop();
  } catch {}

  const rate = clamp(opts.rate ?? parseFloat(process.env.EXPO_PUBLIC_TTS_RATE || '0.97'), 0.5, 1.5);
  const pitch = clamp(opts.pitch ?? parseFloat(process.env.EXPO_PUBLIC_TTS_PITCH || '0.88'), 0.6, 1.4);
  const language = opts.language || DEFAULT_LANGUAGE;
  const isAzureVoice = (id?: string | null) => !!id && AZURE_TTS_VOICES.some((voice) => voice.id === id);
  const localVoice = isAzureVoice(opts.voice) ? undefined : opts.voice;
  const localPreference = isAzureVoice(opts.preferVoiceId) ? null : opts.preferVoiceId;
  const availableLocalVoices = await getVoicesList();
  const selectedLocalVoice = resolveVoiceId(availableLocalVoices, localPreference, localVoice);
  const localSettings = { language, pitch, rate, voice: selectedLocalVoice };
  if (token !== runToken) return false;

  await warmUpTTS();
  notify('speaking');

  let localText = text;
  const azureConfig = await getAzureTtsConfig();
  if (token !== runToken) return false;
  const azureVoice = opts.azureVoice || (isAzureVoice(opts.voice) ? opts.voice : isAzureVoice(opts.preferVoiceId) ? opts.preferVoiceId : undefined);
  const useAzure = opts.useAzure !== false && isAzureTtsConfigured(azureConfig) &&
    (!opts.preferVoiceId || isAzureVoice(opts.preferVoiceId) || !!opts.azureVoice || isAzureVoice(opts.voice));
  if (useAzure) {
    const azureChunks = chunkText(text, 1100);
    let nextFallbackChunk = 0;
    try {
      for (let i = 0; i < azureChunks.length; i++) {
        if (token !== runToken) return false;
        const result = await speakAzureChunk(azureChunks[i], token, rate, pitch, azureVoice);
        if (result === 'stopped') return false;
        nextFallbackChunk = i + 1;
      }
      if (token !== runToken) return false;
      notify('idle');
      opts.onDone?.();
      return true;
    } catch (e: any) {
      await stopAzurePlayback();
      if (token !== runToken) return false;
      localText = azureChunks.slice(nextFallbackChunk).join(' ').trim();
      if (!localText) localText = text;
      const rawMessage = String(e?.message || '');
      const friendlyMessage = /network|fetch|socket|internet/i.test(rawMessage)
        ? 'Azure Speech’e bağlanılamadı.'
        : rawMessage || 'Azure Speech kullanılamıyor.';
      opts.onNotice?.(`${friendlyMessage} Yanıt cihazın yerel sesiyle sürüyor.`);
    }
  }

  const chunks = chunkText(localText);
  for (let i = 0; i < chunks.length; i++) {
    if (token !== runToken) return false;
    let result = await speakOnce(chunks[i], localSettings);
    // Seçili Google voice ID güncel görünse bile motor o ID'yi reddedebilir.
    // Önce Android'in kendi tr-TR varsayılanına dön; ID listesi bozuk olsa da
    // kurulu varsayılan sesle konuşma şansı kalsın.
    if (result === 'error') {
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
  useAzure?: boolean,
  onError?: (message: string) => void,
): Promise<boolean> {
  const isAzureVoice = !!voiceId && AZURE_TTS_VOICES.some((voice) => voice.id === voiceId);
  return speak(SAMPLE, {
    preferVoiceId: isAzureVoice ? null : voiceId,
    azureVoice: isAzureVoice ? voiceId : undefined,
    useAzure: isAzureVoice || useAzure,
    pitch,
    voice: !isAzureVoice ? voiceId || undefined : undefined,
    onError,
  });
}

export async function stopSpeaking() {
  runToken += 1;
  await stopAzurePlayback();
  try {
    await Speech.stop();
  } catch {}
  notify('idle');
}

export async function isSpeakingAsync(): Promise<boolean> {
  if (activeAzureSound) {
    try {
      const status = await activeAzureSound.getStatusAsync();
      if (status.isLoaded && status.isPlaying) return true;
    } catch {}
  }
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
