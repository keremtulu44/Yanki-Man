/**
 * Yankı - Ses Girişi (Android native SpeechRecognizer)
 * @react-native-voice/voice kullanır, TR+EN destekler
 * Fallback: manuel metin girişi
 */

import Voice from '@react-native-voice/voice';
import { Audio } from 'expo-av';

/** Android'de RECORD_AUDIO çalışma zamanı izni olmadan SpeechRecognizer sessizce hata verir. */
export async function ensureMicPermission(): Promise<boolean> {
  try {
    const perm = await Audio.getPermissionsAsync();
    if (perm.granted) return true;
    const req = await Audio.requestPermissionsAsync();
    return !!req.granted;
  } catch {
    return true; // izin API'si yoksa engine kendi sorar
  }
}

export type SpeechState = 'idle' | 'listening' | 'processing';
export type SpeechCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  onResult?: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (error: string) => void;
  onVolume?: (vol: number) => void;
};

let isInitialized = false;
let currentCallbacks: SpeechCallbacks | null = null;
/**
 * Oturum koruması: dinleyiciler yalnızca bir kez bağlanır, ancak her zaman
 * *güncel* callbacks'i çağırır. Aksi halde ikinci dinlemede ilk ekranın
 * (kapanmış bileşenin) geri çağrıları çalışıyordu.
 */
let sessionActive = false;

async function ensureInit() {
  if (isInitialized) return;

  const live = () => (sessionActive ? currentCallbacks : null);

  Voice.onSpeechStart = () => live()?.onStart?.();
  Voice.onSpeechEnd = () => live()?.onEnd?.();
  Voice.onSpeechError = (e: any) => {
    const msg = e?.error?.message || e?.error?.code || JSON.stringify(e);
    const cb = live();
    if (cb) {
      sessionActive = false;
      cb.onError?.(msg);
    }
  };
  Voice.onSpeechResults = (e: any) => {
    const text = e?.value?.[0] || '';
    const cb = live();
    if (text && cb) {
      sessionActive = false; // tek sonuç: çift gönderimi engelle
      cb.onResult?.(text);
    }
  };
  Voice.onSpeechPartialResults = (e: any) => {
    const text = e?.value?.[0] || '';
    if (text) live()?.onPartial?.(text);
  };
  Voice.onSpeechVolumeChanged = (e: any) => {
    live()?.onVolume?.(e?.value ?? 0);
  };

  isInitialized = true;
}

export async function startListening(callbacks: SpeechCallbacks, locale: string = 'tr-TR') {
  await ensureInit();
  currentCallbacks = callbacks;
  sessionActive = true;
  try {
    const micOk = await ensureMicPermission();
    if (!micOk) throw new Error('Mikrofon izni verilmedi. Ayarlar → Uygulamalar → Yankı → İzinler.');
    const available = await Voice.isAvailable();
    if (!available) throw new Error('SpeechRecognizer bu cihazda desteklenmiyor');

    // Önceki oturumu temizle
    try { await Voice.stop(); } catch {}
    try { await Voice.cancel(); } catch {}
    try { await Voice.destroy(); } catch {}

    // Locale: TR öncelikli, EN fallback otomatik
    // Android: tr-TR, en-US
    await Voice.start(locale, {
      EXTRA_PARTIAL_RESULTS: true,
      EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 1500,
    } as any);
  } catch (err: any) {
    sessionActive = false;
    const msg = err?.message || String(err);
    callbacks.onError?.(msg);
    throw err;
  }
}

export async function stopListening() {
  sessionActive = false;
  try {
    await Voice.stop();
  } catch {}
}

export async function cancelListening() {
  sessionActive = false;
  try {
    await Voice.cancel();
  } catch {}
  try {
    await Voice.destroy();
  } catch {}
}

export async function isSpeechAvailable(): Promise<boolean> {
  try {
    const v: any = await (Voice as any).isAvailable();
    return !!v;
  } catch {
    return false;
  }
}

export async function getAvailableLocales(): Promise<string[]> {
  // Android SpeechRecognizer genellikle TR ve EN destekler
  return ['tr-TR', 'en-US'];
}

export function cleanupSpeech() {
  sessionActive = false;
  try { Voice.removeAllListeners(); } catch {}
  isInitialized = false;
  currentCallbacks = null;
}
