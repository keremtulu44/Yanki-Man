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
 *  • Bu modül MediaSession AÇMAZ (v1.3'ten beri yakalama `YankiMediaService`
 *    içinde, kullanıcı onayıyla iki yolla yapılıyor); bu modül yalnız dosya
 *    okur ve gözlem gösterir. Gemini çift basışı için ayrıca not: eşleşmeyen
 *    tuşlar normal akışa iletilir — asistan kısayolları default'ta kalır.
 *  • AudioRecord rotası SpeechRecognizer rotasını kanıtlamaz; giriş
 *    yönlendirmesi bu katmanda ölçülmez.
 *  • Bluetooth (AVRCP) tuşları Bluetooth sürecinde sentezlenir; JS'ten
 *    veya manifest alıcısından görülmeyebilir.
 */
import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

import { getOutputRoute, routeDiagnostic } from './audio-route';
import { DEFAULT_HEADPHONE_POLL_MS, watchNoisyEvents } from './headphone-watch';
import { loadPrefs } from './settings';
import { voiceSupport } from './tts';
import {
  KeymapEventRecord,
  isMiddleKey,
  isStatusFresh,
  readKeymap,
  readKeymapEvents,
  readServiceStatus,
} from './keymap';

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

  /* Tuş atama yapılandırması + servis durumu + tuş olayları — tek
   * kopyalanabilir blok: kalibrasyon doğrulaması için adb gerekmeden
   * "Teşhis çalıştır" çıktısı yeterli olsun. */
  try {
    const { keymap, fileFound: kmFound } = await readKeymap();
    const t = keymap.trigger;
    lines.push('', '— tuş atama (keymap.json) —');
    lines.push(`dosya: ${kmFound ? 'var' : 'yok → varsayılanlar'}`);
    lines.push(`etkin: ${keymap.enabled ? 'açık' : 'KAPALI'} · yakalama: ${keymap.capture ? 'AÇIK' : 'kapalı'}`);
    lines.push(
      `tetik: ${t.name}(${t.keyCode}) · ` +
        (t.holdMs > 0
          ? `basılı tut ${t.holdMs} ms`
          : `${t.taps} basış / ${t.windowMs} ms pencere`) +
        (isMiddleKey(t.keyCode) ? ' · orta tuş ailesi' : ''),
    );
    lines.push(
      t.comboMs > 0
        ? `· ses kombosu: AÇIK (yukarı→aşağı · ${t.comboMs} ms pencere · 1 sn soğuma)`
        : '· ses kombosu: kapalı (ayarlar → “Ses kombosu (yukarı→aşağı)”)',
    );
    // Rapordan çıkan iki yapılandırma tuzağı: kullanıcı "match" satırını
    // görünce tetik bekler ama aşağıdaki ikili tetiklemeyi kapatır.
    if (!keymap.enabled) {
        lines.push('· ⚠ TETİK KAPALI — yakalama kapansa bile tetiklenmez; "Tetik etkin (ana şalter)" aç');
    }
    if (keymap.capture) {
      lines.push('· ⚠ YAKALAMA AÇIK — bu modda tetik YOK (yalnız kayıt); teşhis bitince kapat');
    }
  } catch (e) {
    lines.push(`tuş atama okunamadı: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
  }

  /* Ses çıkışı teşhisi — "sesli cevap gelmiyor" şikayeti için motor/akış
   * ayrımı: sesli yanıt kapalı mı, motor Türkçe ses mi bulamıyor mu? */
  try {
    const prefs = await loadPrefs();
    const vs = await voiceSupport('tr-TR');
    lines.push('', '— ses çıkışı (TTS) —');
    lines.push(
      `sesli yanıt: ${prefs.tts ? 'açık' : '⚠ KAPALI — Ayarlar → Ses aç'} · ` +
        `otomatik ses: ${prefs.naturalVoice ? 'evet' : 'hayır'} · seçili ses: ${prefs.voiceId ?? 'otomatik'}`,
    );
    lines.push(
      vs.available
        ? `motor: ${vs.all.length} Türkçe ses bulundu · önerilen: ${vs.best?.name ?? '?'}`
        : '⚠ motor: TÜRKÇE SES YOK — telefon ayarından TTS motorunu/veri paketini kontrol et (Türkçe ses indir)',
    );
  } catch (e) {
    lines.push(`ses teşhisi okunamadı: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
  }

  try {
    const { status } = await readServiceStatus();
    lines.push('', '— servis (media-service.json) —');
    if (!status) {
      lines.push('kalp atışı yok — servis hiç başlamadı ya da öldü (uygulamayı aç)');
    } else {
      const fresh = isStatusFresh(status, Date.now());
      lines.push(
        `${fresh ? 'taze' : 'BAYAT (>90 sn)'} · yol=${status.path} · izin=${status.granted ? 'evet' : 'HAYIR'} · ` +
          `bildirim=${status.notificationAccess ? 'evet' : 'hayır'} · ` +
          `slot=${status.slotOwned == null ? '?' : status.slotOwned ? 'bizde' : 'başkasında'} · ` +
          `müzik=${status.foreignPlaying ? 'ÇALIYOR' : 'duruyor'} · ` +
          `çıkış=${status.audioRoute}`,
      );
      if (status.error) lines.push(`son hata: ${status.error}`);
      lines.push(
        `son tuş: ${status.lastKeyAt ? new Date(status.lastKeyAt).toLocaleTimeString() : 'yok'} · ` +
          `son tetik: ${status.lastTriggerAt ? new Date(status.lastTriggerAt).toLocaleTimeString() : 'yok'}`,
      );
      if ((status.volEvents ?? 0) > 0 || (status.lastComboAt ?? 0) > 0) {
        // Ses yolu teşhisi: yayın hiç gelmiyorsa kombosu da çalışmaz —
        // "olaylar geliyor mu" sorusunun tek satırlık cevabı.
        lines.push(
          `· ses yayını: ${status.volEvents ?? 0} (STREAM_MUSIC) · son kombosu: ` +
            (status.lastComboAt ? new Date(status.lastComboAt).toLocaleTimeString() : 'yok'),
        );
      }
    }
  } catch (e) {
    lines.push(`servis durumu okunamadı: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
  }

  let keyEvents: KeymapEventRecord[] = [];
  try {
    const { events: ks } = await readKeymapEvents();
    keyEvents = ks;
    lines.push('', `— tuş olayları (en yeni önce, ${keyEvents.length} kayıt) —`);
    if (keyEvents.length === 0) {
      lines.push('kayıt yok — kulaklık tuşuna bas');
    }
    for (const e of keyEvents.slice(0, 12)) {
      const head = `${e.clock ?? ''} ${e.keyName ?? e.keyCode ?? '?'}`;
      if (e.type === 'trigger') {
        lines.push(`· ${head} TETİK (js: ${e.js === true ? 'evet' : 'hayır'})`);
      } else {
        lines.push(`· ${head} ${e.action ?? ''} [${e.state ?? '?'}] (${e.path ?? '?'})`);
      }
    }
    if (keyEvents.length > 12) lines.push(`… ${keyEvents.length - 12} kayıt daha`);
  } catch (e) {
    lines.push(`tuş olayları okunamadı: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
  }

  /* Kalıp analizi — kalibrasyon kararı tek satırda görünsün:
   * basışlar pencereye sığıyor mu (ham üçlü var mı), aralıklar ne,
   * NEXT/PREVIOUS çevirimi var mı, yakalama sayacı 3/3 gördü mü. */
  try {
    const { keymap: km } = await readKeymap();
    const MIDDLE = [79, 85, 126, 127];
    const fam = (c: number) =>
      c === km.trigger.keyCode ||
      (MIDDLE.includes(km.trigger.keyCode) && MIDDLE.includes(c));
    const downs = keyEvents
      .filter((e) => e.type === 'key' && e.action === 'down' && typeof e.keyCode === 'number' && fam(e.keyCode))
      .map((e) => ({ at: e.at, clock: e.clock ?? '', keyName: e.keyName ?? String(e.keyCode) }))
      .sort((a, b) => a.at - b.at);
    lines.push('', '— kalıp analizi (tetik ailesi basışları, eskiden yeniye) —');
    if (downs.length === 0) {
      lines.push('aile basışı yok — yakalama açıkken kulaklık tuşuna bas');
    } else {
      const gaps: number[] = [];
      let cluster = 1;
      let maxCluster = 1;
      let bestAt = downs[0].clock;
      for (let i = 1; i < downs.length; i++) {
        const g = downs[i].at - downs[i - 1].at;
        gaps.push(g);
        if (g <= km.trigger.windowMs) {
          cluster++;
          if (cluster > maxCluster) {
            maxCluster = cluster;
            bestAt = downs[i - cluster + 1].clock;
          }
        } else {
          cluster = 1;
        }
      }
      const lastGaps = gaps.slice(-6);
      lines.push(
        `· ${downs.length} basış · aralıklar: ${lastGaps.length ? lastGaps.join(', ') + ' ms' : '(tek basış)'} · ` +
          `pencere ${km.trigger.windowMs} ms · en büyük küme ${maxCluster}/${km.trigger.taps}`,
      );
      if (km.trigger.holdMs > 0) {
        // Hold jestinde pencere/küme sayımı geçerli ölçü değil — belirleyici
        // olan DOWN→UP süresi (aşağıda). "jesti seçili bırak" demek bu modda
        // yanıltıcıydı: çoğu kulaklık NEXT'i anında yollar, eşik hiç dolmaz.
        lines.push(
          `· jest BASILI TUT (${km.trigger.holdMs} ms) — küme sayımı bu jestte bağlayıcı değil; ` +
            'aşağıdaki UP süresi belirleyici',
        );
      } else if (maxCluster >= km.trigger.taps) {
        lines.push(
          `· ✓ ${km.trigger.taps}'lü kalıp VAR (${bestAt} civarı) — yakalama modunu KAPAT, jesti seçili bırak, tekrar dene`,
        );
      } else {
        lines.push(
          '· ✗ pencereye sığan kalıp YOK — iki olasılık: (a) basışlar yavaş, (b) firmware her denemede TEK olay yolluyor.',
        );
        lines.push(
          '  Ayrım: yakalama AÇIKKEN tek seferde hızlı 3 bas → rapor3 satır mı tek satır mı?',
        );
      }
      const converted = keyEvents.find(
        (e) => e.type === 'key' && (e.keyName === 'NEXT' || e.keyName === 'PREVIOUS'),
      );
      if (converted) {
        lines.push(
          `· ${converted.keyName} kaydı var (${converted.clock ?? '?'}) — çift/üçlü çevirimi olabilir; ` +
            `tek basışta NEXT gelmiyorsa tetik olarak atanabilir`,
        );
      }
      // Capture-match satırını GERÇEK eşleşmeye bağla: herhangi bir "capture
      // match" (ör. 1/1) "3/3 gördü" diye sunuluyordu — kullanıcı yanıltılıyordu.
      // Hold modunda eşleşme "capture hold Xms match" olarak gelir.
      const matchStates = keyEvents
        .map((e) => e.state ?? '')
        .filter((s) => /^capture match \d+\/\d+$/.test(s) || /^capture hold \d+ms match$/.test(s));
      lines.push(
        matchStates.length > 0
          ? `· yakalama sayacı eşleşme gördü (${[...new Set(matchStates)].join(', ')}) — ` +
            'yakalama KAPAT + etkin AÇIK olunca tetiklenmeli'
          : '· yakalama sayacı hiçbir turda eşleşme görmedi',
      );
      // Basılı tutma jesti: UP, DOWN'dan eşikten önce geliyorsa jest DOLMAZ
      // (ör. firmware NEXT'i anında çift olarak yolluyor) → Jest=Tek'e geç.
      if (km.trigger.holdMs > 0) {
        const holdUps = keyEvents.filter(
          (e) => e.type === 'key' && e.action === 'up' && /^capture hold \d+ms$/.test(e.state ?? ''),
        );
        const durs = holdUps
          .map((e) => Number(/^capture hold (\d+)ms$/.exec(e.state ?? '')?.[1]))
          .filter((n) => Number.isFinite(n));
        if (durs.length > 0) {
          const maxDur = Math.max(...durs);
          lines.push(
            maxDur < km.trigger.holdMs
              ? `· ✗ basılı tutma eşiği HİÇ DOLMADI (en uzun UP ${maxDur} ms < ${km.trigger.holdMs} ms) — ` +
                'bu kulaklık NEXT/PREVIOUS olayını anında yolluyor; Jest=Tek seç'
              : `· bazı UP'ler ${maxDur} ms — eşik dolabilir, yakalama kapatıp dene`,
          );
        } else {
          lines.push(
            `· basılı tutma jesti (${km.trigger.holdMs} ms) için UP süresi kaydı yok — ` +
              'kulaklık tuşunu basılı tut, yakalama açıkken tekrar dene',
          );
        }
      }
      const trigRec = keyEvents.find((e) => e.type === 'trigger');
      if (trigRec) {
        lines.push(
          `· tetik kaydı var (${trigRec.clock ?? '?'}, js: ${trigRec.js === true ? 'evet' : 'hayır'}` +
            `${trigRec.via === 'combo' ? ', kaynak: ses kombosu' : ''})`,
        );
      } else if (km.enabled && !km.capture) {
        lines.push(
          '· tetik kaydı YOK — etkin + yakalama kapalıyken bile hiç tetiklenmedi; ' +
            'jest/anahtar eşleşmesini kontrol et',
        );
      }
    }
  } catch (e) {
    lines.push(`kalıp analizi yapılamadı: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
  }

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
 * `ACTION_AUDIO_BECOMING_NOISY` sıralı olmayan broadcast olduğu için native
 * teşhis alıcısı olayı `media-diag.json`'a yazar. JS bu küçük dosyayı izler;
 * ilk okuma tamamlanmadan aralıklı poll başlamaz ve başlangıç anında alınan
 * zaman damgası, bu ilk okuma sırasında gelen yeni olayı da ayırt eder.
 * Varsayılan aralık 500 ms'dir. Bu hâlâ dosya polling'idir, cihaz garantisi
 * değildir; Android davranışı ve gerçek kesme süresi cihazda doğrulanmalıdır.
 *
 * @returns dinlemeyi bırakma işlevi
 */
export function watchHeadphoneUnplug(
  onUnplug: () => void,
  intervalMs = DEFAULT_HEADPHONE_POLL_MS
): () => void {
  if (Platform.OS !== 'android') return () => {};
  return watchNoisyEvents(readMediaDiag, onUnplug, intervalMs);
}
