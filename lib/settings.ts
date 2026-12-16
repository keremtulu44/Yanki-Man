/**
 * Yankı — kullanıcı tercihleri
 *
 * Not: SecureStore anahtar-değer boyutu küçük ve Android'de güvenli ama
 * zaman zaman `setItemAsync` başarısız olabiliyor (kilit ekranı/uygulama
 * arka planda). Tercih kaybını önlemek için önce SecureStore denenir,
 * başarısız olursa SQLite'a yedek yazılır.
 */
import * as SecureStore from 'expo-secure-store';
import { getSecure, saveSecure } from './storage';
import { FOLLOWUP_DEFAULT_MS, clampFollowUp } from './voice-session';

export interface Prefs {
  /** auto | fast | fleet | deep | web | code */
  model: string;
  /** Yanıtları sesli oku */
  tts: boolean;
  /** Gözlemci otomatik tarama aralığı (dakika) — min 30 */
  observerMinutes: number;
  /** Fixed city for weather chat and routines; empty means ask, never read GPS or invent weather. */
  weatherLocation: string;
  /** Dokunsal geri bildirim */
  haptics: boolean;
  /** Uygulama içi ipuçlarını göster */
  hints: boolean;
  /** TTS hızı */
  rate: number;
  /** Seçilen TTS sesi (cihaz ses kimliği). null = otomatik */
  voiceId: string | null;
  /** TTS perdesi — düşük = daha derin/az robotik */
  pitch: number;
  /** İlk açılış tanıtımı bitti mi */
  onboarded: boolean;
  /** Sesli yanıt için cihazın sesini otomatik seç (varsayılan) */
  naturalVoice: boolean;
  /**
   * SESLİ TAKİP PENCERESİ (ms).
   *
   * Yanıt okunduktan sonra mikrofonun kaç ms açık kalacağı. 0 = kapalı.
   * SINIRSIZ DİNLEME YOK: üst sınır 15 sn, varsayılan 12 sn. Süre dolunca
   * oturum kendiliğinden kapanır (kullanıcı konuşmazsa kayıt sürmez).
   */
  voiceFollowUpMs: number;
  /** User opt-in: speak due reminders and listen briefly in a visible FGS. */
  handsFreeReminderReplies: boolean;
  /** Greet before starting a new voice-recognition turn. */
  voiceGreetingEnabled: boolean;
  /** Local, user-editable greeting pool; one short phrase per entry. */
  voiceGreetingPool: string[];
  /** Optional user-selected forms of address, used about once per four triggers. */
  voiceVocatives: string[];
  /** Rotation state so consecutive triggers do not repeat across app restarts. */
  voiceGreetingCount: number;
  voiceGreetingLast: string;
  voiceGreetingLastVocative: string;
}

// Takip penceresi sınırları TEK KAYNAK: lib/voice-session.ts
export {
  FOLLOWUP_MIN_MS,
  FOLLOWUP_MAX_MS,
  FOLLOWUP_DEFAULT_MS,
  clampFollowUp,
} from './voice-session';

export const DEFAULT_PREFS: Prefs = {
  model: 'auto',
  tts: true,
  observerMinutes: 30,
  weatherLocation: '',
  haptics: true,
  hints: true,
  rate: 0.97,
  voiceId: null,
  // Perde: cihazın Türkçe sesi çoğunlukla kadın tınılı. 1.0 altı değerler
  // (özellikle 0.88) göğüs rezonansını artırıp daha tok/erkek bir izlenim
  // verir. Kullanıcı VoiceSheet'ten Doğal (1.06) / Sıcak (0.98) seçebilir.
  pitch: 0.88,
  onboarded: false,
  naturalVoice: true,
  voiceFollowUpMs: FOLLOWUP_DEFAULT_MS,
  // Background microphone activation must be an explicit user opt-in.
  handsFreeReminderReplies: false,
  voiceGreetingEnabled: true,
  voiceGreetingPool: ['Buradayım, birlikte bakalım.', 'Seni dinliyorum. Nereden başlayalım?', 'Yankı burada; aklındakini anlatabilirsin.', 'Buradayım. Acelemiz yok.'],
  voiceVocatives: [],
  voiceGreetingCount: 0,
  voiceGreetingLast: '',
  voiceGreetingLastVocative: '',
};

const KEY = 'yanki.prefs.v3';
/** v1/v2 anahtarları okunur (göç), yeni veri v3'e yazılır. */
const LEGACY_KEYS = ['yanki.prefs.v2'];

export async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = (await SecureStore.getItemAsync(KEY)) || (await legacyRaw());
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return normalizePrefs(parsed);
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

async function legacyRaw(): Promise<string | null> {
  for (const key of LEGACY_KEYS) {
    try {
      const value = await SecureStore.getItemAsync(key);
      if (value) return value;
    } catch {}
  }
  // En son çare: storage'daki yedek
  return getSecure(KEY);
}

function normalizePrefs(parsed: Partial<Prefs>): Prefs {
  const merged = { ...DEFAULT_PREFS, ...parsed };
  const storedFollowUp = clampFollowUp(parsed.voiceFollowUpMs);
  // 5 seconds was the previous built-in default (not a selectable value).
  // Upgrade only that implicit default; preserve explicit user choices.
  const voiceFollowUpMs = storedFollowUp === 5000 ? FOLLOWUP_DEFAULT_MS : storedFollowUp;
  const previousDefaultGreetings = ['Buradayım, seni dinliyorum.', 'Yankı burada, buyur.', 'Dinliyorum, nasıl yardımcı olayım?'];
  const savedGreetings = Array.isArray(parsed.voiceGreetingPool)
    ? parsed.voiceGreetingPool.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 160)).filter(Boolean).slice(0, 12)
    : null;
  const isPreviousDefault = savedGreetings?.length === previousDefaultGreetings.length &&
    savedGreetings.every((item, index) => item === previousDefaultGreetings[index]);
  const voiceGreetingPool = !savedGreetings || isPreviousDefault
    ? [...DEFAULT_PREFS.voiceGreetingPool]
    : savedGreetings;
  return {
    ...merged,
    weatherLocation: typeof parsed.weatherLocation === 'string' ? parsed.weatherLocation.trim().slice(0, 80) : '',
    voiceGreetingPool,
    voiceVocatives: Array.isArray(parsed.voiceVocatives)
      ? parsed.voiceVocatives.filter((item): item is string => typeof item === 'string').map((item) => item.trim().slice(0, 32)).filter(Boolean).slice(0, 8)
      : [...DEFAULT_PREFS.voiceVocatives],
    voiceGreetingCount: Number.isFinite(parsed.voiceGreetingCount) ? Math.max(0, Math.floor(parsed.voiceGreetingCount as number)) : 0,
    voiceGreetingLast: typeof parsed.voiceGreetingLast === 'string' ? parsed.voiceGreetingLast : '',
    voiceGreetingLastVocative: typeof parsed.voiceGreetingLastVocative === 'string' ? parsed.voiceGreetingLastVocative : '',
    voiceFollowUpMs,
  };
}

export async function savePrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const current = await loadPrefs();
  const next = normalizePrefs({ ...current, ...patch });
  const raw = JSON.stringify(next);
  try {
    await SecureStore.setItemAsync(KEY, raw);
  } catch {
    await saveSecure(KEY, raw);
  }
  return next;
}
