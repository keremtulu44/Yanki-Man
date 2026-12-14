/**
 * keymap parsing tests (pure JS, not a handset test).
 *
 * These exercise the same parsers used by lib/keymap.ts: the config file
 * UI→native, the event log native→UI, the service heartbeat, and the
 * trigger payload. They do not verify FileObserver, the FGS, or a real
 * headset press on a device.
 */
import {
  DEFAULT_KEYMAP,
  HEARTBEAT_MS,
  MEDIA_KEY_EVENT,
  STATUS_STALE_MS,
  isMiddleKey,
  isStatusFresh,
  keyNameOf,
  parseKeymap,
  parseKeymapEvents,
  parseServiceStatus,
  parseTriggerPayload,
} from '../lib/keymap-parse';

let passed = 0;
let failed = 0;
function check(condition: unknown, label: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.log(`  ✗ ${label}`);
  }
}

async function main() {
  console.log('[keymap — varsayılanlar ve sözleşme]');

  check(MEDIA_KEY_EVENT === 'yankiMediaKey', 'olay adı sözleşmeyle senkron: yankiMediaKey');
  check(DEFAULT_KEYMAP.trigger.keyCode === 85, 'varsayılan tetik tuşu 85 (PLAY_PAUSE)');
  check(DEFAULT_KEYMAP.trigger.taps === 3, 'varsayılan basış sayısı 3');
  check(DEFAULT_KEYMAP.trigger.windowMs === 700, 'varsayılan pencere 700 ms');
  check(DEFAULT_KEYMAP.trigger.holdMs === 0, 'varsayılan holdMs 0 (basış modu)');
  check(DEFAULT_KEYMAP.enabled === true && DEFAULT_KEYMAP.capture === false, 'varsayılanlar: açık, yakalama kapalı');
  check(HEARTBEAT_MS === 30_000 && STATUS_STALE_MS === 90_000, 'kalp atışı 30 sn, bayatlama 90 sn');
  check(keyNameOf(85) === 'PLAY_PAUSE' && keyNameOf(87) === 'NEXT', 'keyNameOf ortak tuşlar');
  check(keyNameOf(12345) === 'KEYCODE_12345', 'keyNameOf bilinmeyen tuş');

  console.log('[keymap — parseKeymap dayanıklılığı]');

  const full = JSON.stringify({
    version: 1,
    enabled: false,
    capture: true,
    trigger: { keyCode: 87, name: 'NEXT', pattern: 'triple', taps: 2, windowMs: 500, junk: 1 },
    updatedAt: 123,
  });
  const parsed = parseKeymap(full);
  check(parsed.enabled === false && parsed.capture === true, 'geçerli alanlar okunur');
  check(parsed.trigger.keyCode === 87 && parsed.trigger.taps === 2 && parsed.trigger.windowMs === 500, 'tetik alanları okunur');
  check(parsed.updatedAt === 123, 'updatedAt okunur');

  for (const [label, raw] of [
    ['bozuk JSON', '{yok boyle'],
    ['boş metin', '   '],
    ['null değil tip', 'null'],
    ['dizi', '[1,2]'],
    ['sayı', '42'],
  ] as const) {
    const d = parseKeymap(raw);
    check(
      d.enabled === true && d.trigger.keyCode === 85 && d.trigger.taps === 3 && d.trigger.windowMs === 700,
      `varsayılanlara düşer: ${label}`,
    );
  }

  // alan bazlı aralık/denetime düşmeler (native loadConfig ile aynı sınırlar)
  const badTrigger = (patch: Record<string, unknown>) =>
    parseKeymap(JSON.stringify({ trigger: { keyCode: 85, taps: 3, windowMs: 700, ...patch } })).trigger;

  check(badTrigger({ keyCode: -5 }).keyCode === 85, 'negatif keyCode → varsayılan');
  check(badTrigger({ keyCode: 99999 }).keyCode === 85, 'aşırı büyük keyCode → varsayılan');
  check(badTrigger({ keyCode: 85.5 }).keyCode === 85, 'tam sayı olmayan keyCode → varsayılan');
  check(badTrigger({ taps: 0 }).taps === 3, 'taps < 1 → varsayılan');
  check(badTrigger({ taps: 1 }).taps === 1, 'taps 1 = tek basış geçerli');
  check(badTrigger({ taps: 9 }).taps === 3, 'taps > 5 → varsayılan');
  check(badTrigger({ windowMs: 50 }).windowMs === 700, 'window < 300 → varsayılan');
  check(badTrigger({ windowMs: 99999 }).windowMs === 700, 'window > 3000 → varsayılan');
  check(badTrigger({ pattern: 'quad' }).pattern === 'triple', 'bilinmeyen pattern → triple (whitelist)');
  check(badTrigger({ holdMs: 650 }).holdMs === 650 && badTrigger({ holdMs: 650 }).pattern === 'hold', 'holdMs > 0 → hold modu');
  check(badTrigger({ holdMs: -10 }).holdMs === 0, 'negatif holdMs → varsayılan (0)');
  check(badTrigger({ holdMs: 99999 }).holdMs === 0, 'holdMs > 3000 → varsayılan (0)');
  check(badTrigger({ holdMs: 650.5 }).holdMs === 0, 'tam sayı olmayan holdMs → varsayılan');
  check(badTrigger({ holdMs: 0 }).pattern === 'triple', 'holdMs 0 → triple korunur');
  check(badTrigger({ name: 7 }).name === 'PLAY_PAUSE', 'sayısal name → keyCode’dan türetilir');
  check(parseKeymap(JSON.stringify({ enabled: 'yes' })).enabled === true, 'dize enabled → varsayılan');
  check(parseKeymap(JSON.stringify({ capture: 1 })).capture === false, 'sayısal capture → varsayılan');
  check(parseKeymap(JSON.stringify({ trigger: { keyCode: 87 } })).trigger.name === 'NEXT', 'eksik name → keyCode’dan türetilir');

  console.log('[keymap — parseKeymapEvents]');

  check(parseKeymapEvents('').length === 0, 'boş metin → []');
  check(parseKeymapEvents('bozuk').length === 0, 'bozuk JSON → []');
  check(parseKeymapEvents('{"a":1}').length === 0, 'nesne (dizi değil) → []');
  check(parseKeymapEvents('[null, 3, "x"]').length === 0, 'geçersiz kayıtlar elelenir');

  const events = parseKeymapEvents(JSON.stringify([
    { type: 'trigger', at: 1000, keyCode: 85, keyName: 'PLAY_PAUSE', js: true },
    { type: 'key', at: 900, keyCode: 85, keyName: 'PLAY_PAUSE', action: 'down', path: 'listener', state: 'hold' },
    { type: 'key', at: 950, keyCode: 87, action: 'up', state: 'pass' },
    { type: 'secret', at: 9999 },
    { type: 'key', at: 'x' },
    'garbage',
  ]));
  check(events.length === 3, 'yalnız key/trigger kayıtları kalır (3)');
  check(events[0].at === 1000 && events[1].at === 950 && events[2].at === 900, 'en yeni başta sıralanır');
  check(events[0].type === 'trigger' && events[0].js === true, 'tetik kaydı alanları korunur');
  check(events[2].state === 'hold' && events[2].path === 'listener', 'tuş kaydı alanları korunur');

  console.log('[keymap — parseServiceStatus / tazelik]');

  check(parseServiceStatus('') === null, 'boş kalp atışı → null');
  check(parseServiceStatus('bozuk') === null, 'bozuk kalp atışı → null');
  check(parseServiceStatus('{"v":1}') === null, 'at’sız kalp atışı → null');

  const st = parseServiceStatus(JSON.stringify({
    v: 1, at: 5000, pid: 123, path: 'listener', granted: true, notificationAccess: false,
    slotOwned: true, enabled: true, capture: false, lastKeyAt: 4000, lastTriggerAt: 0, error: null,
  }));
  check(st !== null && st.path === 'listener' && st.granted === true && st.slotOwned === true, 'geçerli kalp atışı okunur');
  check(st !== null && st.error === null && st.notificationAccess === false, 'error null / bildirim erişimi false');
  check(st !== null && st.foreignPlaying === false, 'foreignPlaying alanı yoksa false');
  const stPlay = parseServiceStatus(JSON.stringify({ at: 5000, path: 'session', foreignPlaying: true }));
  check(stPlay !== null && stPlay.foreignPlaying === true, 'foreignPlaying true okunur (müzik çalıyor)');
  check(st !== null && st.audioRoute === 'unknown', 'audioRoute yoksa unknown');
  const stRt = parseServiceStatus(JSON.stringify({ at: 5000, path: 'listener', audioRoute: 'bluetooth' }));
  check(stRt !== null && stRt.audioRoute === 'bluetooth', 'audioRoute bluetooth okunur');
  check(stRt !== null && stRt.privateOutput === undefined, 'generic bluetooth route alone never proves private output');
  const privateStatus = parseServiceStatus(JSON.stringify({ at: 5000, audioRoute: 'wired', privateOutput: true }));
  check(privateStatus?.privateOutput === true, 'explicit private output is preserved');
  const genericStatus = parseServiceStatus(JSON.stringify({ at: 5000, audioRoute: 'bluetooth', privateOutput: false }));
  check(genericStatus?.privateOutput === false, 'explicit generic Bluetooth output is not private');
  check(parseServiceStatus(JSON.stringify({ at: 5000, privateOutput: 'true' }))?.privateOutput === undefined, 'invalid private-output types are ignored');
  const weird = parseServiceStatus(JSON.stringify({ at: 1, path: 'telepati' }));
  check(weird !== null && weird.path === 'none', 'bilinmeyen yol → none');
  check(isStatusFresh(st, 5000 + 89_000), '89 sn içinde taze');
  check(!isStatusFresh(st, 5000 + 91_000), '91 sn sonra bayat');
  check(!isStatusFresh(null, 0), 'olmayan durum taze sayılmaz');
  check(privateStatus !== null && isStatusFresh(privateStatus, 5000 + 30_000), 'fresh explicit private status is eligible for gating');
  check(privateStatus !== null && !isStatusFresh(privateStatus, 5000 + 91_000), 'stale explicit private status is not eligible');

  console.log('[keymap — parseTriggerPayload]');

  const payload = parseTriggerPayload({ matched: true, keyCode: 85, keyName: 'PLAY_PAUSE', at: 777 });
  check(payload !== null && payload.keyCode === 85 && payload.at === 777, 'geçerli tetik payload’ı');
  check(parseTriggerPayload({ matched: false, keyCode: 85 }) === null, 'matched:false kabul edilmez');
  check(parseTriggerPayload({ keyCode: 85 }) === null, 'matched alanı yoksa kabul edilmez');
  check(parseTriggerPayload(null) === null, 'null payload');
  const noName = parseTriggerPayload({ matched: true, keyCode: 87, at: 1 });
  check(noName !== null && noName.keyName === 'NEXT', 'eksik keyName keyCode’dan türetilir');

  console.log('[keymap — orta tuş ailesi]');

  check(isMiddleKey(79), '79 HEADSETHOOK ailede');
  check(isMiddleKey(85), '85 PLAY_PAUSE ailede');
  check(isMiddleKey(126), '126 PLAY ailede');
  check(isMiddleKey(127), '127 PAUSE ailede');
  check(!isMiddleKey(87), '87 NEXT ailede değil');
  check(!isMiddleKey(88), '88 PREVIOUS ailede değil');
  check(!isMiddleKey(86), '86 STOP ailede değil');
  check(keyNameOf(89) === 'REWIND', '89 REWIND adı');
  check(keyNameOf(90) === 'FAST_FORWARD', '90 FAST_FORWARD adı');
  check(keyNameOf(79) === 'HEADSETHOOK' && keyNameOf(126) === 'PLAY' && keyNameOf(127) === 'PAUSE',
    'aile adları native ile aynı');

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
