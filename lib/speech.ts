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

async function ensureInit(callbacks: SpeechCallbacks) {
  if (isInitialized) {
    currentCallbacks = callbacks;
    return;
  }

  Voice.onSpeechStart = () => callbacks.onStart?.();
  Voice.onSpeechEnd = () => callbacks.onEnd?.();
  Voice.onSpeechError = (e: any) => {
    const msg = e?.error?.message || e?.error?.code || JSON.stringify(e);
    callbacks.onError?.(msg);
  };
  Voice.onSpeechResults = (e: any) => {
    const text = e?.value?.[0] || '';
    if (text) callbacks.onResult?.(text);
  };
  Voice.onSpeechPartialResults = (e: any) => {
    const text = e?.value?.[0] || '';
    if (text) callbacks.onPartial?.(text);
  };
  Voice.onSpeechVolumeChanged = (e: any) => {
    callbacks.onVolume?.(e?.value ?? 0);
  };

  currentCallbacks = callbacks;
  isInitialized = true;
}

export async function startListening(callbacks: SpeechCallbacks, locale: string = 'tr-TR') {
  await ensureInit(callbacks);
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
    const msg = err?.message || String(err);
    callbacks.onError?.(msg);
    throw err;
  }
}

export async function stopListening() {
  try {
    await Voice.stop();
  } catch {}
}

export async function cancelListening() {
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
  try { Voice.removeAllListeners(); } catch {}
  isInitialized = false;
  currentCallbacks = null;
}
