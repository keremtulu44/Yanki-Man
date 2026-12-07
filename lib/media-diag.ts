/**
 * Yankı — cihaz teşhisi (gerçek olay okuma)
 *
 * S24 FE + Havit H655BT (üçlü basış → Yankı) için ölçüm katmanı.
 *
 * ── NE YAPAR ────────────────────────────────────────────────────────────
 *  • `android-native/MediaKeyDiagReceiver.kt` dosyasının yazdığı
 *    `media-diag.json` dosyasını okur → GERÇEK yakalanan medya olayları.
 *  • Ses çıkış rotasını `lib/audio-route` üzerinden gösterir.
 *  • Hangi ölçümün yapılamadığını açıkça yazar.
 *
 * ── NE YAPMAZ (dürüst sınırlar) ─────────────────────────────────────────
 *  • `ACTION_MEDIA_BUTTON` Android 5+ sıralı broadcast'tir; öncelikli
 *    MediaSession'a gider. Manifest alıcımız ÇOĞU ZAMAN çağrılmaz.
 *    → Dosyanın boş olması "tuş gelmiyor" KANITI DEĞİLDİR.
 *  • Bu modül MediaSession AÇMAZ. MediaSession sahibi olmak Gemini'nin
 *    çift basışını etkileyebilir — kullanıcı onayı olmadan yapılmaz.
 *  • AudioRecord rotası SpeechRecognizer rotasını kanıtlamaz; giriş
 *    yönlendirmesi bu katmanda ölçülmez.
 *  • Bluetooth (AVRCP) tuşları Bluetooth sürecinde sentezlenir; JS'ten
 *    veya manifest alıcısından görülmeyebilir.
 */
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

import { getOutputRoute, routeDiagnostic } from './audio-route';

/** Native alıcının yazdığı dosya — `context.filesDir` kökü. */
const DIAG_FILE = 'media-diag.json';

export type MediaDiagEvent = {
  at: number;
  clock: string;
  action: string;
  keyName?: string;
  keyCode?: number;
  repeat?: number;
  downTime?: number;
  eventTime?: number;
  source?: string;
  /** 'noisy' = kulaklık/BT ayrıldı; 'media' = tuş olayı */
  kind?: 'media' | 'noisy' | string;
};

function docDir(): string | null {
  // expo-file-system 19: documentDirectory hâlâ string | null
  const d = (FileSystem as unknown as { documentDirectory?: string | null }).documentDirectory;
  return d ?? null;
}

/**
 * Kenar boşluklarını temizleyip güvenli biçimde ayrıştırır.
 * Bozuk/eksik dosya → boş liste (çökme yok).
 */
export function parseMediaDiag(raw: unknown): MediaDiagEvent[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];

  const out: MediaDiagEvent[] = [];
  for (const item of arr) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Record<string, unknown>;
    const at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0;
    const clock = typeof o.clock === 'string' ? o.clock : '';
    const action = typeof o.action === 'string' ? o.action : '';
    if (!action) continue;
    out.push({
      at,
      clock,
      action,
      keyName: typeof o.keyName === 'string' ? o.keyName : undefined,
      keyCode: typeof o.keyCode === 'number' ? o.keyCode : undefined,
      repeat: typeof o.repeat === 'number' ? o.repeat : undefined,
      downTime: typeof o.downTime === 'number' ? o.downTime : undefined,
      eventTime: typeof o.eventTime === 'number' ? o.eventTime : undefined,
      source: typeof o.source === 'string' ? o.source : undefined,
      kind: typeof o.kind === 'string' ? o.kind : undefined,
    });
  }
  // En yeni önce; bozuk `at` değerleri sona düşer.
  out.sort((a, b) => b.at - a.at);
  return out;
}

/** Gerçek dosyayı okur. Hata → boş liste (sessiz çökme yok, sebep raporlanır). */
export async function readMediaDiag(): Promise<{
  events: MediaDiagEvent[];
  error?: string;
  fileFound: boolean;
}> {
  if (Platform.OS !== 'android') {
    return { events: [], fileFound: false, error: 'yalnız Android' };
  }
  const dir = docDir();
  if (!dir) return { events: [], fileFound: false, error: 'dizin erişilemedi' };

  try {
    const info = await FileSystem.getInfoAsync(dir + DIAG_FILE);
    if (!info.exists) return { events: [], fileFound: false };
    const raw = await FileSystem.readAsStringAsync(dir + DIAG_FILE);
    return { events: parseMediaDiag(raw), fileFound: true };
  } catch (e) {
    return {
      events: [],
      fileFound: false,
      error: e instanceof Error ? e.message : 'okunamadı',
    };
  }
}

/**
 * İnsan-okur teşhis raporu.
 *
 * Önemli: hiçbir satır "tuş çalışmıyor/çalışıyor" HÜKMÜ vermez.
 * Yalnız "şu olaylar geldi, şu ölçümler yapılamadı" der.
 */
export async function buildDiagnosticReport(): Promise<string> {
  const { events, error, fileFound } = await readMediaDiag();

  const lines: string[] = ['— Yankı cihaz teşhisi —'];

  lines.push(`medya olayı: ${events.length} kayıt`);
  if (events.length === 0) {
    lines.push(
      fileFound
        ? '· dosya var, içi boş'
        : '· dosya yok — alıcı hiç olay almadı'
    );
    lines.push(
      '· DİKKAT: bu "tuş gelmiyor" demek DEĞİL. Android 5+ medya tuşu',
      '  sıralı broadcast; öncelikli MediaSession alır, manifest alıcısı',
      '  çoğu zaman çağrılmaz. Bluetooth (AVRCP) tuşları hiç görünmez.'
    );
  } else {
    for (const e of events.slice(0, 8)) {
      const key = e.keyName ?? e.action;
      const rpt = e.repeat && e.repeat > 0 ? ` ×${e.repeat + 1}` : '';
      const src = e.source ? ` [${e.source}]` : '';
      lines.push(`· ${e.clock} ${key}${rpt}${src}`);
    }
    if (events.length > 8) lines.push(`· … ${events.length - 8} olay daha`);
  }
  if (error) lines.push(`okuma hatası: ${error}`);

  lines.push('', '— ses rotası —', routeDiagnostic(), `güncel: ${getOutputRoute()}`);

  lines.push(
    '',
    '— ölçülemeyenler (cihaz gerekir) —',
    '· MediaSession sahipliği: açılmadı (Gemini çift basışını etkileyebilir)',
    '· varsayılan asistan ataması: değiştirilmedi',
    '· konuşma tanıma GİRİŞ rotası: bu katmanda görünmez',
    '· kilit ekranı davranışı: ilk kilit ile sonraki kilit farklı ölçülür',
    '· üçlü basışın boş görünmesi atanabilir olay KANITI değildir'
  );

  return lines.join('\n');
}

/* ───────────────────────── gizlilik bekçisi ───────────────────────────── */

/**
 * Kulaklık/BT ayrıldığında çalışacak geri çağrıyı kurar.
 *
 * `ACTION_AUDIO_BECOMING_NOISY` sıralı OLMAYAN bir broadcast olduğu için
 * manifest alıcısı gerçekten çağrılır — bu, "cihazda test edilmedi" olsa da
 * Android belgelerinde önerilen ve güvenilir olan yoldur. Medya TUŞU
 * olaylarıyla karıştırılmamalı: onlar sıralıdır ve çoğu zaman görünmez.
 *
 * @returns dinlemeyi bırakma işlevi
 */
export function watchHeadphoneUnplug(onUnplug: () => void, intervalMs = 1500): () => void {
  if (Platform.OS !== 'android') return () => {};
  let lastSeenAt = 0;
  let stopped = false;
  let busy = false;

  const tick = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      const { events } = await readMediaDiag();
      // Yalnız bu bekçi kurulduktan SONRA gelen yeni noisy olayları
      for (const e of events) {
        if (e.at <= lastSeenAt) break; // sıralı: en yeni başta
        if (e.kind === 'noisy') {
          lastSeenAt = e.at;
          try {
            onUnplug();
          } catch {
            /* geri çağrı hatası dinlemeyi bozmaz */
          }
          return;
        }
      }
      const newest = events[0];
      if (newest) lastSeenAt = Math.max(lastSeenAt, newest.at);
    } catch {
      /* okuma hatası: sessizce devam */
    } finally {
      busy = false;
    }
  };

  // Bekçi kurulduğu andaki olayları "geçmiş" say — eski olay yeniden tetiklemesin.
  void readMediaDiag()
    .then(({ events }) => {
      if (events[0]) lastSeenAt = events[0].at;
    })
    .catch(() => {});

  const id = setInterval(() => void tick(), intervalMs);
  return () => {
    stopped = true;
    clearInterval(id);
  };
}
