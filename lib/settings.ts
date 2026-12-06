/**
 * Yankı — kullanıcı tercihleri (SecureStore'da JSON)
 */
import * as SecureStore from 'expo-secure-store';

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
}

export const DEFAULT_PREFS: Prefs = {
  model: 'auto',
  tts: true,
  observerMinutes: 30,
  haptics: true,
  hints: true,
  rate: 0.98,
  voiceId: null,
  pitch: 0.9,
};

const KEY = 'yanki.prefs.v2';

export async function loadPrefs(): Promise<Prefs> {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<Prefs>;
    return { ...DEFAULT_PREFS, ...parsed };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export async function savePrefs(patch: Partial<Prefs>): Promise<Prefs> {
  const current = await loadPrefs();
  const next = { ...current, ...patch };
  try {
    await SecureStore.setItemAsync(KEY, JSON.stringify(next));
  } catch {}
  return next;
}
