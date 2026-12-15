/**
 * Yankı — tuş atama köprüsü (JS ↔ native, dosya üzerinden; modül yok)
 *
 * ── NE YAPAR ────────────────────────────────────────────────────────────
 *  • `keymap.json` (UI→native): tetik tuşu, basış sayısı, pencere, yakalama
 *    modu. Native servis `FileObserver` ile yazar yazmaz yeniden okur.
 *  • `media-keymap.json` (native→UI): gelen tuş olayları + tetik kaydı
 *    (en yeni başta, native ~40 kayıtla sınırlar).
 *  • `media-service.json` (native→UI): 30 sn kalp atışı — hangi yol aktif,
 *    izinler, slot sondaylası, son hata.
 *
 * ── DOSYA KÖPRÜSÜ NEDEN ────────────────────────────────────────────────
 *  `context.filesDir` == expo-file-system `documentDirectory` kökü;
 *  native modül ret edilmişti. RN timer'ları arka planda durduğu için
 *  tetik push'u native→JS `emitDeviceEvent` ile yapılır — dosyalar yalnız
 *  durum + tetik yedeği (`js:false` kaydı) taşır.
 *
 * Ayrıştırıcılar saf JS olduğu için `lib/keymap-parse.ts`'te durur
 * (Node testleri RN importu olmadan koşar — `lib/headphone-watch` deseni).
 */
import { DeviceEventEmitter, Platform } from 'react-native';
import * as FileSystem from 'expo-file-system';

import {
  Keymap,
  KeymapEventRecord,
  KeymapTrigger,
  MEDIA_KEY_EVENT,
  ServiceStatus,
  keyNameOf,
  parseKeymap,
  parseKeymapEvents,
  parseServiceStatus,
} from './keymap-parse';
import type { MediaCmd } from './media-cmd';

export * from './keymap-parse';

const KEYMAP_FILE = 'keymap.json';
const EVENTS_FILE = 'media-keymap.json';
const SERVICE_FILE = 'media-service.json';
const MEDIA_CMD_FILE = 'media-cmd.json';
const MEDIA_CMD_ACK_FILE = 'media-cmd-ack.json';
const MEDIA_CMD_ACK_TIMEOUT_MS = 2500;

let mediaCommandSequence = 0;
let mediaCommandQueue: Promise<void> = Promise.resolve();

function docDir(): string | null {
  const d = (FileSystem as unknown as { documentDirectory?: string | null }).documentDirectory;
  return d ?? null;
}

async function readRaw(file: string): Promise<{ raw: string | null; error?: string; fileFound: boolean }> {
  if (Platform.OS !== 'android') return { raw: null, fileFound: false, error: 'yalnız Android' };
  const dir = docDir();
  if (!dir) return { raw: null, fileFound: false, error: 'dizin erişilemedi' };
  try {
    const info = await FileSystem.getInfoAsync(dir + file);
    if (!info.exists) return { raw: null, fileFound: false };
    const raw = await FileSystem.readAsStringAsync(dir + file);
    return { raw, fileFound: true };
  } catch (e) {
    return { raw: null, fileFound: false, error: e instanceof Error ? e.message : 'okunamadı' };
  }
}

/** Güncel yapılandırma (yok/bozuk → varsayılanlar). */
export async function readKeymap(): Promise<{ keymap: Keymap; fileFound: boolean; error?: string }> {
  const { raw, fileFound, error } = await readRaw(KEYMAP_FILE);
  return { keymap: parseKeymap(raw), fileFound, error };
}

/**
 * Yapılandırmayı yazar → native `FileObserver` anında yeniden okur.
 *
 * Doğrudan hedef dosyaya yazılır: native CLOSE_WRITE olayını dinler;
 * tmp+rename olayı tetiklemezdi. Yazma ortada kesilirse dosya bozuk olur,
 * iki taraf da varsayılanlara düşer; bir sonraki kayıt düzeltir.
 */
export async function writeKeymap(
  patch: Partial<Omit<Keymap, 'trigger'>> & { trigger?: Partial<KeymapTrigger> },
): Promise<void> {
  const dir = docDir();
  if (!dir) throw new Error('dizin erişilemedi');
  const { keymap } = await readKeymap();
  const next: Keymap = {
    ...keymap,
    ...patch,
    trigger: { ...keymap.trigger, ...(patch.trigger ?? {}) },
    updatedAt: Date.now(),
  };
  // ad, keyCode'dan türetilmiş olsun ki UI ile native aynı adı görsün
  next.trigger.name = keyNameOf(next.trigger.keyCode);
  next.trigger.pattern = next.trigger.holdMs > 0 ? 'hold' : 'triple';
  await FileSystem.writeAsStringAsync(dir + KEYMAP_FILE, JSON.stringify(next, null, 2));
}

/**
 * Medya komutu → native servis (dosya köprüsü, modül yok).
 * `YankiMediaService` `media-cmd.json`'ı `FileObserver` ile izler; yazılır
 * yazılmaz komut uygulanır (oynat/durdur/ileri/geri/ses). Yalnız Android.
 */
export async function sendMediaCommand(cmd: MediaCmd): Promise<void> {
  await sendNativeMediaCommand(cmd);
}

/** Komutları sıraya koyar; native servis onaylamadan sonraki dosya yazılmaz. */
function sendNativeMediaCommand(cmd: MediaCmd | { kind: 'beep'; tone?: 'open' | 'closed' }): Promise<void> {
  const task = mediaCommandQueue.then(() => writeAndAwaitMediaCommand(cmd));
  // Bir başarısız komut kuyruğun geri kalanını kilitlemesin.
  mediaCommandQueue = task.catch(() => {});
  return task;
}

async function writeAndAwaitMediaCommand(cmd: MediaCmd | { kind: 'beep'; tone?: 'open' | 'closed' }): Promise<void> {
  if (Platform.OS !== 'android') throw new Error('Medya kontrolü yalnız Android’de desteklenir');
  const dir = docDir();
  if (!dir) throw new Error('dizin erişilemedi');
  const id = `${Date.now()}-${++mediaCommandSequence}`;
  await FileSystem.writeAsStringAsync(
    dir + MEDIA_CMD_FILE,
    JSON.stringify({ ...cmd, id, at: Date.now() }),
  );

  const deadline = Date.now() + MEDIA_CMD_ACK_TIMEOUT_MS;
  while (Date.now() < deadline) {
    try {
      const info = await FileSystem.getInfoAsync(dir + MEDIA_CMD_ACK_FILE);
      if (info.exists) {
        const ack = JSON.parse(await FileSystem.readAsStringAsync(dir + MEDIA_CMD_ACK_FILE));
        if (ack?.id === id) return;
      }
    } catch {
      // Native yazımı sürüyor olabilir; sonraki kısa aralıkta tekrar oku.
    }
    await new Promise((resolve) => setTimeout(resolve, 35));
  }
  throw new Error('Native medya servisi komutu onaylamadı');
}

/**
 * Dinleme başlangıç sesi — native `ToneGenerator` ile çalınır, TTS'den
 * BAĞIMSIZ (motor bozuksa bile kilitli ekranda duyulabilir geri bildirim
 * sağlar). Servis `media-cmd.json`'daki `kind:"beep"`i görünce bip'i çalar.
 */
export async function sendBeep(tone: 'open' | 'closed' = 'open'): Promise<void> {
  await sendNativeMediaCommand({ kind: 'beep', tone });
}

/** Tuş olayları + tetik kayıtları (en yeni başta). */
export async function readKeymapEvents(): Promise<{ events: KeymapEventRecord[]; fileFound: boolean; error?: string }> {
  const { raw, fileFound, error } = await readRaw(EVENTS_FILE);
  return { events: parseKeymapEvents(raw), fileFound, error };
}

/**
 * Yerel tetik simülasyonu — `yankiMediaKey` olayını uygulama içinde
 * kendimiz yayarız (kulaklık/native gerekmez). Amaç AYIRMA: dinleme
 * başlarsa JS yolu (bridge + dinleyici + tanıyıcı) tamamdır, gerçek
 * üçlü basıştaki sorun native veya kulaklık firmware tarafında demektir;
 * başlamazsa sorun JS/izin/tanıyıcı taraftadır.
 *
 * Not: `app/index.tsx` dinleyicisi 1.5 sn zincir koruması taşır — çok
 * hızlı art arda basılırsa ikinci olay sayılır.
 */
export function simulateMediaTrigger(keyCode = 85): void {
  DeviceEventEmitter.emit(MEDIA_KEY_EVENT, {
    matched: true,
    keyCode,
    keyName: keyNameOf(keyCode),
    at: Date.now(),
  });
}

/** Servis kalp atışı; dosya yoksa null (servis hiç başlamamış olabilir). */
export async function readServiceStatus(): Promise<{ status: ServiceStatus | null; fileFound: boolean; error?: string }> {
  const { raw, fileFound, error } = await readRaw(SERVICE_FILE);
  return { status: parseServiceStatus(raw), fileFound, error };
}
