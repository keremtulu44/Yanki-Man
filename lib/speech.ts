/**
 * Yankı — Ses Girişi (expo-speech-recognition)
 *
 * Android'in yerleşik SpeechRecognizer'ını (Google) kullanır.
 * Eski @react-native-voice/voice paketi Android 14+ / RN 0.76'da yerel çökme
 * ürettiği için kaldırıldı; bu modül Expo ile uyumlu ve bakımlı.
 *
 * Arayüz eskisiyle aynı: startListening / stopListening / cancelListening.
 */
import {
  ExpoSpeechRecognitionModule as SR,
  addSpeechRecognitionListener,
  isRecognitionAvailable,
  getSupportedLocales,
} from 'expo-speech-recognition';

export type SpeechState = 'idle' | 'listening' | 'processing';
export type SpeechCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  onResult?: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (error: string) => void;
  onVolume?: (vol: number) => void;
};

let bound = false;
let sessionActive = false;
let currentCallbacks: SpeechCallbacks | null = null;
const subscriptions: { remove: () => void }[] = [];

function live() {
  return sessionActive ? currentCallbacks : null;
}

function bind() {
  if (bound) return;
  bound = true;

  subscriptions.push(
    addSpeechRecognitionListener('start', () => {
      live()?.onStart?.();
    })
  );

  subscriptions.push(
    addSpeechRecognitionListener('result', (event) => {
      const cb = live();
      if (!cb) return;
      const transcript = event.results?.[0]?.transcript?.trim();
      if (!transcript) return;
      if (event.isFinal) {
        sessionActive = false; // tek final sonuç: çift gönderimi engelle
        cb.onResult?.(transcript);
      } else {
        cb.onPartial?.(transcript);
      }
    })
  );

  subscriptions.push(
    addSpeechRecognitionListener('error', (event) => {
      const cb = live();
      if (!cb) return;
      sessionActive = false;
      if (event.error === 'aborted') return; // kullanıcı iptal etti, sessiz geç
      cb.onError?.(friendlyError(event.error, event.message));
    })
  );

  subscriptions.push(
    addSpeechRecognitionListener('end', () => {
      const cb = live();
      if (!cb) return;
      cb.onEnd?.();
    })
  );

  subscriptions.push(
    addSpeechRecognitionListener('volumechange', (event) => {
      const v = typeof event?.value === 'number' ? event.value : 0;
      // -2..10 aralığını 0..1'e indir
      live()?.onVolume?.(Math.max(0, Math.min(1, (v + 2) / 12)));
    })
  );
}

function friendlyError(code: string, message?: string): string {
  switch (code) {
    case 'not-allowed':
      return 'Mikrofon izni verilmedi. Ayarlar → Uygulamalar → Yankı → İzinler.';
    case 'no-speech':
    case 'speech-timeout':
      return 'Ses duyamadım. Mikrofona yakın konuşup tekrar dene.';
    case 'network':
      return 'Konuşma tanıma için internet gerekiyor.';
    case 'busy':
      return 'Tanıma meşgul. Bir saniye sonra tekrar dene.';
    case 'language-not-supported':
      return 'Cihazda Türkçe konuşma tanıma yüklü değil. Google uygulamasından Türkçe paketi indir.';
    case 'service-not-allowed':
      return 'Konuşma tanıma servisi kapalı. Google uygulaması → Ses → Konuşma tanıma.';
    case 'audio-capture':
      return 'Mikrofon başka bir uygulama tarafından kullanılıyor.';
    default:
      return message || 'Konuşma tanıma hatası. Tekrar dene.';
  }
}

export async function ensureMicPermission(): Promise<boolean> {
  try {
    const perm = await SR.getPermissionsAsync();
    if (perm.granted) return true;
    const req = await SR.requestPermissionsAsync();
    return !!req.granted;
  } catch {
    // İzin API'si yoksa motor kendi sorar
    return true;
  }
}

export async function startListening(callbacks: SpeechCallbacks, locale: string = 'tr-TR') {
  bind();
  currentCallbacks = callbacks;
  sessionActive = true;

  if (!isRecognitionAvailable()) {
    sessionActive = false;
    const msg = 'Bu cihazda konuşma tanıma yok. Google uygulamasını güncelle.';
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  const micOk = await ensureMicPermission();
  if (!micOk) {
    sessionActive = false;
    const msg = 'Mikrofon izni verilmedi. Ayarlar → Uygulamalar → Yankı → İzinler.';
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  try {
    SR.start({
      lang: locale,
      interimResults: true,
      continuous: false,
      maxAlternatives: 1,
      addsPunctuation: true,
      requiresOnDeviceRecognition: false,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
    });
  } catch (e: any) {
    sessionActive = false;
    const msg = e?.message || 'Mikrofon başlatılamadı';
    callbacks.onError?.(msg);
    throw e;
  }
}

export async function stopListening() {
  // stop(): tanıyıcıyı durdurur ve varsa final sonucu teslim eder.
  try {
    SR.stop();
  } catch {}
}

export async function cancelListening() {
  sessionActive = false;
  try {
    SR.abort();
  } catch {}
}

export async function isSpeechAvailable(): Promise<boolean> {
  try {
    return !!isRecognitionAvailable();
  } catch {
    return false;
  }
}

export async function getAvailableLocales(): Promise<string[]> {
  try {
    const res = await getSupportedLocales();
    return res.locales || [];
  } catch {
    return ['tr-TR', 'en-US'];
  }
}

export function cleanupSpeech() {
  sessionActive = false;
  currentCallbacks = null;
}
