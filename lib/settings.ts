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

export interface Prefs {
  /** auto | fast | fleet | deep | web | code */
  model: string;
  /** Yanıtları sesli oku */
  tts: boolean;
  /** Gözlemci otomatik tarama aralığı (dakika) — min 30 */
  observerMinutes: number;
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
  /** Sesli yanıt için "en doğal sesi" otomatik seç (varsayılan) */
  naturalVoice: boolean;
  /**
   * SESLİ TAKİP PENCERESİ (ms).
   *
   * Yanıt okunduktan sonra mikrofonun kaç ms açık kalacağı. 0 = kapalı.
   * SINIRSIZ DİNLEME YOK: üst sınır 15 sn, varsayılan 5 sn. Süre dolunca
   * oturum kendiliğinden kapanır (kullanıcı konuşmazsa kayıt sürmez).
   */
  voiceFollowUpMs: number;
}

/** Takip penceresi sınırları — ayar ne yazarsa yazsın bu aralığa sıkışır. */
export const FOLLOWUP_MIN_MS = 0;
export const FOLLOWUP_MAX_MS = 15_000;
export const FOLLOWUP_DEFAULT_MS = 5_000;

export function clampFollowUp(ms: unknown): number {
  const n = Number(ms);
  if (!Number.isFinite(n)) return FOLLOWUP_DEFAULT_MS;
  return Math.max(FOLLOWUP_MIN_MS, Math.min(FOLLOWUP_MAX_MS, Math.round(n)));
}

export const DEFAULT_PREFS: Prefs = {
  model: 'auto',
  tts: true,
  observerMinutes: 30,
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
};

const KEY = 'yanki.prefs.v3';
/** v1/v2 anahtarları okunur (göç), yeni veri v3'e yazılır. */
const LEGACY_KEYS = ['yanki.prefs.v2'];

export async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = (await SecureStore.getItemAsync(KEY)) || (await legacyRaw());
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return { ...DEFAULT_PREFS, ...parsed };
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

export async function savePrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const current = await loadPrefs();
  const next = { ...current, ...patch };
  const raw = JSON.stringify(next);
  try {
    await SecureStore.setItemAsync(KEY, raw);
  } catch {
    await saveSecure(KEY, raw);
  }
  return next;
}
