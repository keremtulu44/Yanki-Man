/**
 * Yankı — ses rotası gözlemi
 *
 * AMAÇ: kulaklık çıkarıldığında / Bluetooth koptuğunda özel yanıtın
 * HOPARLÖRDEN devam etmemesi.
 *
 * DÜRÜST SINIRLAR (bunlar cihaz doğrulaması gerektirir, test edilmedi):
 *  • expo-speech-recognition rotayı göstermiyor. Burada yalnız ORTAK ses
 *    çıkış rotasını okuyabiliyoruz (Expo API'si yoksa bilinmiyor = 'unknown').
 *  • "AudioRecord rotası ≠ SpeechRecognizer rotası" kuralı korunuyor:
 *    bu dosya tanıma girişini ÖLÇMEZ, yalnız çıkış rotasını izler.
 *  • Android 12+ `AudioManager.getCommunicationDevice()` gerçek giriş
 *    yönlendirmesini verir; bu modül oraya native köprü olmadan erişemez.
 *
 * Gerçek cihazda doğrulanacaklar:
 *  - Kulaklık çıkınca `speak()` çağrısı kesiliyor mu?
 *  - Kesme kararı Android `ACTION_AUDIO_BECOMING_NOISY` ile mi geliyor?
 */
import { Platform } from 'react-native';
import * as Speech from 'expo-speech';

export type OutputRoute = 'speaker' | 'headphones' | 'bluetooth' | 'unknown';

/**
 * Gözlemlenebilir çıkış rotası.
 *
 * Expo'da doğrudan rota API'si olmadığı için durum ÇAĞIRAN tarafından
 * bildirilir (voice route) ve burada yalnız saklanır. `unknown` iken
 * güvenli davranış: sesi kesme kararını vermemek (kullanıcıyı sessiz
 * bırakmamak).
 */
let currentRoute: OutputRoute = 'unknown';

export function getOutputRoute(): OutputRoute {
  return currentRoute;
}

export function setOutputRoute(route: OutputRoute): void {
  currentRoute = route;
}

/**
 * Rota "özel" (kulaklık/BT) iken hoparlöre düştüyse TRUE.
 * Bu durumda devam eden konuşmayı kesmek gerekir — gizlilik.
 */
export function shouldStopOnRouteChange(from: OutputRoute, to: OutputRoute): boolean {
  // Kulaklık/BT → hoparlör geçişi: kes.
  if ((from === 'headphones' || from === 'bluetooth') && to === 'speaker') return true;
  // Bilinmeyen → hoparlör: temkinli ol. Kullanıcı kulaklıkta sanıyor olabilir.
  if (from === 'unknown' && to === 'speaker') return false; // emin değiliz → kesme
  return false;
}

/**
 * Yeni rota bildirildiğinde çağrılır. Kesme gerekiyorsa konuşmayı durdurur.
 * @returns gerçekten kesildi mi
 */
export async function handleRouteChange(next: OutputRoute): Promise<boolean> {
  const prev = currentRoute;
  currentRoute = next;
  if (!shouldStopOnRouteChange(prev, next)) return false;
  try {
    await Speech.stop();
    return true;
  } catch {
    return false;
  }
}

/** Teşhis metni — Ayarlar → ses teşhisi için. */
export function routeDiagnostic(): string {
  return [
    `platform: ${Platform.OS}`,
    `çıkış rotası: ${currentRoute}`,
    'not: bu ölçüm YALNIZ ses çıkışıdır.',
    'konuşma tanıma girişi ayrı ölçülmelidir (native köprü gerekir).',
  ].join('\n');
}
