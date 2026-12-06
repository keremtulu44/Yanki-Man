/**
 * Yankı - Ses Çıkışı (Android native TextToSpeech)
 * expo-speech kullanır - erkek sesi tercihi
 */

import * as Speech from 'expo-speech';

export type TTSState = 'idle' | 'speaking' | 'paused';

let ttsState: TTSState = 'idle';
let listeners: Set<(state: TTSState) => void> = new Set();

function notify(state: TTSState) {
  ttsState = state;
  listeners.forEach((cb) => cb(state));
}

export function addTTSListener(cb: (state: TTSState) => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getTTSState() {
  return ttsState;
}

export interface SpeakOptions {
  language?: string; // tr-TR, en-US
  pitch?: number; // 0.5 - 2.0
  rate?: number; // 0.0 - 1.0 (expo), biz 0.8-1.2 arası
  voice?: string;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: string) => void;
}

export async function speak(text: string, opts: SpeakOptions = {}) {
  if (!text?.trim()) return;

  // Önceki konuşmayı durdur
  try { await Speech.stop(); } catch {}

  const rate = opts.rate ?? parseFloat(process.env.EXPO_PUBLIC_TTS_RATE || '1.0');
  const pitch = opts.pitch ?? parseFloat(process.env.EXPO_PUBLIC_TTS_PITCH || '0.95');

  notify('speaking');

  const language = opts.language || 'tr-TR';

  // Mevcut sesleri kontrol et - erkek sesi seç
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    // Android'de erkek sesi bulmaya çalış
    // voices: { identifier, name, language, quality }
    const trVoices = voices.filter((v) => v.language?.includes('tr'));
    const maleVoices = trVoices.filter((v) =>
      v.name.toLowerCase().includes('male') ||
      v.name.toLowerCase().includes('erkek') ||
      v.identifier.toLowerCase().includes('male')
    );
    // Eğer erkek sesi varsa kullan, yoksa ilk TR sesi
    // Expo konuşurken voice paramı identifier alır
    const chosenVoice = maleVoices[0] || trVoices[0];
    if (chosenVoice) {
      opts.voice = chosenVoice.identifier;
    }
  } catch {}

  return new Promise<void>((resolve) => {
    Speech.speak(text, {
      language,
      pitch: Math.max(0.5, Math.min(2.0, pitch)),
      rate: Math.max(0.5, Math.min(1.5, rate)),
      voice: opts.voice,
      onDone: () => {
        notify('idle');
        opts.onDone?.();
        resolve();
      },
      onStopped: () => {
        notify('idle');
        opts.onStopped?.();
        resolve();
      },
      onError: (e) => {
        notify('idle');
        opts.onError?.(String(e));
        resolve();
      },
    });
  });
}

export async function stopSpeaking() {
  try {
    await Speech.stop();
  } catch {}
  notify('idle');
}

export async function isSpeakingAsync(): Promise<boolean> {
  return await Speech.isSpeakingAsync();
}

export async function getVoices() {
  try {
    return await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
}
