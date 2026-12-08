/**
 * Yankı — Ses Girişi (expo-speech-recognition)
 *
 * Android'in yerleşik SpeechRecognizer'ını (Google) kullanır.
 * Eski @react-native-voice/voice paketi Android 14+ / RN 0.76'da yerel çökme
 * ürettiği için kaldırıldı; bu modül Expo ile uyumlu ve bakımlı.
 *
 * Çökme korumaları (v1.2):
 *  • Çifte `start()` engellenir (ikinci çağrı native tarafta çöker).
 *  • Her oturumda yalnızca BİR final sonuç işlenir; `end` gelmezse bekçi
 *    zaman aşımı oturumu kapatır (arayüz "dinliyorum"da asılı kalmaz).
 *  • TTS konuşurken mikrofon açılmaz (audio focus çakışması bazı cihazlarda
 *    tanıyıcıyı çökertiyor) — çağıran taraf `stopSpeaking()` çağırır, burada
 *    da son bir güvence olarak `abort` edilir.
 *  • Tanıma servisi yok / dil paketi yok → Türkçe, eyleme dönük mesaj.
 *
 * KRİTİK (release SIGSEGV düzeltmesi — "mikrofon tuşuna basınca anında çökme"):
 *  Paketin `addSpeechRecognitionListener` export'u `addListener` metodunu
 *  `this` BAĞLAMINDAN ÇIKARIP bare olarak sunuyor:
 *      export const addSpeechRecognitionListener = Module.addListener;
 *  Bare çağrída `this = undefined` olur. EventEmitter'ın C++ `addListenerHost`
 *  fonksiyonu `thisValue.getObject(runtime)` çağırır; jsi.h'de bu yöntem
 *  yalnız `assert(isObject())` ile korunur — release (NDEBUG) derlemesinde
 *  assert silinir, `cloneObject(nullptr)` → Hermes'te null+0xa8 okuma →
 *  **SIGSEGV (mqt_js), uygulama anında kapanır**. (tombstone_31/00 ile
 *  doğrulandı: DecoratedHostFunction → libexpo-modules-core → libhermes.)
 *  Bu yüzden burada HER ŞEY `SR.` üzerinden metod çağrısı yapılır;
 *  paketin bare export'ları (addListener / isRecognitionAvailable) KULLANILMAZ.
 */
import { ExpoSpeechRecognitionModule as SR, getSupportedLocales } from 'expo-speech-recognition';
import { createSpeechStartGate } from './speech-start-gate';

export type SpeechState = 'idle' | 'listening' | 'processing';

export type SpeechCallbacks = {
  onStart?: () => void;
  onEnd?: () => void;
  onResult?: (text: string) => void;
  onPartial?: (text: string) => void;
  onError?: (error: string) => void;
  onVolume?: (vol: number) => void;
};

/** Dinleme üst sınırı: takılan tanıyıcıyı kapat (ms) */
const LISTEN_TIMEOUT = 20_000;
/** Son kısmi sonuçtan sonra sessizlik: otomatik bitir (ms) */
const SILENCE_TIMEOUT = 2_600;

/**
 * Teşhis logu — release APK'da logcat `ReactNativeJS` etiketiyle okunur:
 *   adb logcat -d -s ReactNativeJS
 * "Panel 1 sn'de sessizce kapanıyor" gibi belirsiz arızaları olay-bazlı
 * izlemek için. `volumechange` LOG LANMAZ (120 ms'de bir gelir, logu boğar).
 */
function dbg(...args: unknown[]) {
  console.log('[SES]', ...args);
}

let bound = false;
let sessionActive = false;
const startGate = createSpeechStartGate();
let currentCallbacks: SpeechCallbacks | null = null;
const subscriptions: { remove: () => void }[] = [];
let hardTimer: ReturnType<typeof setTimeout> | null = null;
let silenceTimer: ReturnType<typeof setTimeout> | null = null;

function live() {
  return sessionActive ? currentCallbacks : null;
}

function clearTimers() {
  if (hardTimer) clearTimeout(hardTimer);
  if (silenceTimer) clearTimeout(silenceTimer);
  hardTimer = null;
  silenceTimer = null;
}

/** Oturumu güvenli kapat: tek sefer çağrılır. */
function finishSession(reason: 'end' | 'error' | 'cancel', errorMessage?: string) {
  const cb = currentCallbacks;
  const wasActive = sessionActive;
  sessionActive = false;
  clearTimers();
  dbg('finishSession:', reason, errorMessage ?? '');
  if (!wasActive || !cb) return;
  if (reason === 'end') cb.onEnd?.();
  if (reason === 'error' && errorMessage) cb.onError?.(errorMessage);
}

function armSilenceTimer() {
  if (silenceTimer) clearTimeout(silenceTimer);
  silenceTimer = setTimeout(() => {
    // Kullanıcı konuşmayı bitirdi ama final sonuç gelmedi: durdur.
    if (sessionActive) {
      try {
        SR.stop();
      } catch {}
    }
  }, SILENCE_TIMEOUT);
}

function bind() {
  if (bound) return;
  bound = true;

  subscriptions.push(
    SR.addListener('start', () => {
      dbg('olay: start (tanıyıcı hazır)');
      live()?.onStart?.();
      if (hardTimer) clearTimeout(hardTimer);
      hardTimer = setTimeout(() => {
        if (sessionActive) {
          try {
            SR.stop();
          } catch {}
        }
      }, LISTEN_TIMEOUT);
    })
  );

  subscriptions.push(
    SR.addListener('speechstart', () => {
      dbg('olay: speechstart (ses algılandı)');
      armSilenceTimer();
    })
  );

  subscriptions.push(
    SR.addListener('result', (event) => {
      const cb = live();
      const transcript = event.results?.[0]?.transcript?.trim();
      dbg('olay: result final=', event.isFinal, 'metin=', (transcript || '').slice(0, 60));
      if (!cb) return;
      if (!transcript) return;
      if (event.isFinal) {
        // Tek final sonuç: çift gönderimi engelle
        sessionActive = false;
        clearTimers();
        cb.onResult?.(transcript);
      } else {
        cb.onPartial?.(transcript);
        armSilenceTimer();
      }
    })
  );

  subscriptions.push(
    SR.addListener('nomatch', () => {
      // Sessizlik / anlaşılamayan ses: hata saymayız, oturum sonu gelir.
      dbg('olay: nomatch (ses anlaşılmadı)');
    })
  );

  subscriptions.push(
    SR.addListener('error', (event) => {
      const cb = live();
      const code = String(event.error || '');
      dbg('olay: error', code, event.message ?? '');
      if (!cb) return;
      if (code === 'aborted' || code === 'no-speech' || code === 'speech-timeout') {
        // Kullanıcı iptal etti / ses yok: sessizce bitir
        finishSession('cancel');
        cb.onEnd?.();
        return;
      }
      finishSession('error', friendlyError(code, event.message));
    })
  );

  subscriptions.push(
    SR.addListener('end', () => {
      dbg('olay: end (tanıyıcı kapandı)');
      finishSession('end');
    })
  );

  subscriptions.push(
    SR.addListener('volumechange', (event) => {
      const v = typeof event?.value === 'number' ? event.value : 0;
      // SDK belgesi: -2..10 → 0..1 (konuşma anında 0'a yakın olabilir)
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
      return 'Cihazda Türkçe konuşma paketi yok. Speech Recognition & Synthesis uygulamasında Türkçe dilini indir.';
    case 'service-not-allowed':
      return 'Konuşma tanıma servisi kapalı. Speech Recognition & Synthesis uygulamasını etkinleştir veya güncelle.';
    case 'audio-capture':
      return 'Mikrofon başka bir uygulama tarafından kullanılıyor.';
    case 'client':
      return 'Tanıma istemcisi hata verdi. Uygulamayı yeniden başlat.';
    case 'insufficient-resources':
      return 'Cihazda konuşma tanıma için yeterli kaynak yok. Biraz sonra tekrar dene.';
    default:
      return message || 'Konuşma tanıma hatası. Tekrar dene.';
  }
}

/** Mikrofon + konuşma tanıma izinlerini ister (tek yerden). */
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

/** Tanıma bu cihazda gerçekten kullanılabilir mi? (servis + dil paketi) */
export async function isSpeechAvailable(): Promise<boolean> {
  try {
    return !!SR.isRecognitionAvailable();
  } catch {
    return false;
  }
}

export async function hasTurkishRecognition(): Promise<boolean> {
  try {
    const res = await getSupportedLocales({ androidRecognitionServicePackage: undefined } as any);
    const locales = res?.locales ?? [];
    if (!locales.length) return true; // bilgi yok → denemeyi engelleme
    return locales.some((l: string) => l.toLowerCase().startsWith('tr'));
  } catch {
    return true;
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

export function isListening(): boolean {
  return sessionActive;
}

export async function startListening(callbacks: SpeechCallbacks, locale: string = 'tr-TR') {
  dbg('startListening →', locale);
  // Önceki oturum takılı kaldıysa temizle; yeni istek eskisini geçersiz kılsın.
  if (sessionActive) await cancelListening();
  const generation = startGate.begin();
  bind();
  currentCallbacks = callbacks;

  const available = SR.isRecognitionAvailable();
  dbg('tanıma kullanılabilir:', available);
  if (!available) {
    const message = 'Bu cihazda konuşma tanıma yok. Google uygulamasını güncelle.';
    if (startGate.isCurrent(generation) && currentCallbacks === callbacks) {
      currentCallbacks = null;
      callbacks.onError?.(message);
    }
    throw new Error('Tanıma yok');
  }

  const micOk = await ensureMicPermission();
  dbg('mikrofon izni:', micOk, '· gate güncel:', startGate.isCurrent(generation));
  // Permission sheet may outlive the bounded follow-up window or user cancel.
  // Never start a native recognizer after that request has been invalidated.
  if (!startGate.isCurrent(generation)) return;
  if (!micOk) {
    const msg = 'Mikrofon izni verilmedi. Ayarlar → Uygulamalar → Yankı → İzinler.';
    if (currentCallbacks === callbacks) currentCallbacks = null;
    callbacks.onError?.(msg);
    throw new Error(msg);
  }

  try {
    if (!startGate.isCurrent(generation)) return;
    sessionActive = true;
    dbg('SR.start çağrılıyor…');
    await SR.start({
      lang: locale,
      interimResults: true,
      continuous: false,
      maxAlternatives: 1,
      // Noktalama: yazıya dökerken cümle bitişi ekler (Android 13+ yararlanır)
      addsPunctuation: true,
      // Çevrimdışı model varsa kullan; yoksa motora bırak (internet)
      requiresOnDeviceRecognition: false,
      volumeChangeEventOptions: { enabled: true, intervalMillis: 120 },
      androidIntentOptions: {
        EXTRA_LANGUAGE_MODEL: 'free_form',
        EXTRA_PARTIAL_RESULTS: true,
        // Konuşma bitince otomatik dur
        EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: 1800,
        EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS: 900,
        EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: 1800,
      },
    } as any);
    dbg('SR.start döndü (native olaylar bekleniyor)');
  } catch (e: any) {
    dbg('SR.start HATASI:', e?.message ?? e);
    // A cancelled/stale native start must not notify a later UI turn.
    if (!startGate.isCurrent(generation)) return;
    sessionActive = false;
    if (currentCallbacks === callbacks) currentCallbacks = null;
    const msg = e?.message || 'Mikrofon başlatılamadı';
    callbacks.onError?.(msg);
    throw e;
  }
}

/** Tanıyıcıyı durdurur; varsa final sonucu teslim eder. */
export async function stopListening() {
  if (!sessionActive) return;
  try {
    SR.stop();
  } catch {}
}

/** Sonucu beklemeden iptal eder (arayüz kapandığında). */
export async function cancelListening() {
  dbg('cancelListening (iptal edildi)');
  startGate.invalidate();
  sessionActive = false;
  currentCallbacks = null;
  clearTimers();
  try {
    SR.abort();
  } catch {}
}

export function cleanupSpeech() {
  startGate.invalidate();
  sessionActive = false;
  currentCallbacks = null;
  clearTimers();
  subscriptions.forEach((s) => {
    try {
      s.remove();
    } catch {}
  });
  subscriptions.length = 0;
  bound = false;
}
