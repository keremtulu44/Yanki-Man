/**
 * Yankı — tuş atama ayrıştırıcılar (saf JS; Expo/RN importu YOK)
 *
 * `lib/keymap.ts` dosya okuma/yazmayı (expo-file-system) taşır; buradaki
 * işlevler safdır ki Node testleri (`scripts/keymap.test.ts`) bunları
 * doğrudan çalıştırabilsin — repo geleneği: `lib/headphone-watch.ts`
 * aynı yüzden ayrık.
 *
 * Sözleşme (native `YankiMediaService.loadConfig` ile senkron):
 *  • `keymap.json`      UI→native yapılandırma
 *  • `media-keymap.json` native→UI tuş olayları (en yeni başta)
 *  • `media-service.json` native→UI 30 sn kalp atışı
 *  • `yankiMediaKey`     native→JS eşleşme olayı adı
 *
 * Dayanıklılık: bozuk JSON / yanlış tip / aralık dışı alan → varsayılan
 * (çökme yok). Native de aynı sınırları uygular, taraflar uyuşur.
 */

/** Native `YankiMediaService.EVENT_NAME` ile senkron. */
export const MEDIA_KEY_EVENT = 'yankiMediaKey';

/** Kalp atışı arası 30 sn; 3 atım kaçıncılık = servis öldü sayılır. */
export const HEARTBEAT_MS = 30_000;
export const STATUS_STALE_MS = HEARTBEAT_MS * 3;

export type KeymapTrigger = {
  keyCode: number;
  name: string;
  pattern: string;
  taps: number;
  windowMs: number;
  /** >0 → jest "basılı tutma" (eşik dolduğunda tetik); 0 → basış sayısı modu. */
  holdMs: number;
  /** >0 → ses basamağı "yukarı→aşağı" kombosu etkin (pencere ms); 0 → kapalı. */
  comboMs: number;
};

export type Keymap = {
  version: number;
  enabled: boolean;
  capture: boolean;
  trigger: KeymapTrigger;
  updatedAt: number;
};

export type KeymapEventRecord = {
  type: 'key' | 'trigger';
  at: number;
  clock?: string;
  keyCode?: number;
  keyName?: string;
  action?: string;
  repeat?: number;
  eventTime?: number;
  path?: string;
  /** pass | count N/M | hold | match | capture 1/3… | capture hold… | disabled | forward */
  state?: string;
  /** tetik kaydında: JS olayı gerçekten gönderildi mi */
  js?: boolean;
  /** tetik kaydında kaynak: 'tuş' (medya tuşu) | 'combo' (ses yukarı-aşağı) */
  via?: string;
};

export type ServiceStatus = {
  v: number;
  at: number;
  pid: number;
  path: 'listener' | 'session' | 'none';
  granted: boolean;
  notificationAccess: boolean;
  slotOwned: boolean | null;
  enabled: boolean;
  capture: boolean;
  /** yol A sınırı: yabancı (bizim olmayan) bir paket şu anda çalıyor */
  foreignPlaying: boolean;
  /** Known media playback; null when permission is absent and music could be playing. */
  mediaPlaying?: boolean | null;
  /** native kalp atışındaki ses çıkışı tahmini: bluetooth|wired|speaker|unknown */
  audioRoute: string;
  /** Conservative native classification: only a known private output, never a generic speaker. */
  privateOutput?: boolean;
  lastKeyAt: number;
  lastTriggerAt: number;
  /** son ses kombosu tetiki (yoksa 0) */
  lastComboAt?: number;
  /** servis başlangıcından beri gelen STREAM_MUSIC ses yayını sayısı (teşhis) */
  volEvents?: number;
  error: string | null;
};

/** Native `loadConfig` ile birebir senkron varsayılanlar. */
export const DEFAULT_KEYMAP: Keymap = {
  version: 1,
  enabled: true,
  capture: false,
  trigger: { keyCode: 85, name: 'PLAY_PAUSE', pattern: 'triple', taps: 3, windowMs: 700, holdMs: 0, comboMs: 0 },
  updatedAt: 0,
};

/** KeyEvent adlandırma — native `keyName` ile aynı tablo. */
export function keyNameOf(code: number): string {
  switch (code) {
    case 79: return 'HEADSETHOOK';
    case 85: return 'PLAY_PAUSE';
    case 86: return 'STOP';
    case 87: return 'NEXT';
    case 88: return 'PREVIOUS';
    case 89: return 'REWIND';
    case 90: return 'FAST_FORWARD';
    case 126: return 'PLAY';
    case 127: return 'PAUSE';
    case 130: return 'RECORD';
    case 25: return 'VOICE_ASSIST';
    case 231: return 'ASSIST';
    default: return `KEYCODE_${code}`;
  }
}

/** Orta tuş ailesi — native `MIDDLE_KEYS` ile aynı liste. */
const MIDDLE_KEYS = [79, 85, 126, 127];

/**
 * Tetik orta tuş ailesinden biriyse (varsayılan 85 dahil) sistem/cihaz
 * duruma göre 126/127/79 gönderse de basış sayılır — native ile aynı kural.
 */
export function isMiddleKey(code: number): boolean {
  return MIDDLE_KEYS.includes(code);
}

function isObj(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function intIn(v: unknown, lo: number, hi: number, fallback: number): number {
  return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : fallback;
}

function defaults(): Keymap {
  return { ...DEFAULT_KEYMAP, trigger: { ...DEFAULT_KEYMAP.trigger } };
}

/**
 * dayanıklılık: bozuk JSON / yanlış tip / aralık dışı alan → varsayılan.
 * Native `loadConfig` aynı sınırları uygular (taps 1..5, windowMs 300..3000,
 * holdMs 0..3000).
 */
export function parseKeymap(raw: unknown): Keymap {
  if (typeof raw !== 'string' || !raw.trim()) return defaults();
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return defaults();
  }
  if (!isObj(o)) return defaults();

  const t = isObj(o.trigger) ? o.trigger : {};
  const keyCode = intIn(t.keyCode, 1, 1000, DEFAULT_KEYMAP.trigger.keyCode);
  const pattern = typeof t.pattern === 'string' && t.pattern === 'triple' ? t.pattern : 'triple';
  const holdMs = intIn(t.holdMs, 0, 3000, DEFAULT_KEYMAP.trigger.holdMs);
  const trigger: KeymapTrigger = {
    keyCode,
    name: typeof t.name === 'string' && t.name ? t.name : keyNameOf(keyCode),
    // jest türü holdMs'ten türetilir (UI ile native aynı okur)
    pattern: holdMs > 0 ? 'hold' : pattern,
    taps: intIn(t.taps, 1, 5, DEFAULT_KEYMAP.trigger.taps),
    windowMs: intIn(t.windowMs, 300, 3000, DEFAULT_KEYMAP.trigger.windowMs),
    holdMs,
    comboMs: intIn(t.comboMs, 0, 3000, DEFAULT_KEYMAP.trigger.comboMs),
  };
  return {
    version: intIn(o.version, 1, 99, DEFAULT_KEYMAP.version),
    enabled: typeof o.enabled === 'boolean' ? o.enabled : DEFAULT_KEYMAP.enabled,
    capture: typeof o.capture === 'boolean' ? o.capture : DEFAULT_KEYMAP.capture,
    trigger,
    updatedAt: typeof o.updatedAt === 'number' && Number.isFinite(o.updatedAt) ? o.updatedAt : 0,
  };
}

/** En yeni başta; bozuk kayıt elelenir, `at` sayısal olmayanlar düşer. */
export function parseKeymapEvents(raw: unknown): KeymapEventRecord[] {
  if (typeof raw !== 'string' || !raw.trim()) return [];
  let arr: unknown;
  try {
    arr = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out: KeymapEventRecord[] = [];
  for (const item of arr) {
    if (!isObj(item)) continue;
    if (item.type !== 'key' && item.type !== 'trigger') continue;
    const at = typeof item.at === 'number' && Number.isFinite(item.at) ? item.at : null;
    if (at === null) continue;
    out.push({
      type: item.type,
      at,
      clock: typeof item.clock === 'string' ? item.clock : undefined,
      keyCode: typeof item.keyCode === 'number' ? item.keyCode : undefined,
      keyName: typeof item.keyName === 'string' ? item.keyName : undefined,
      action: typeof item.action === 'string' ? item.action : undefined,
      repeat: typeof item.repeat === 'number' ? item.repeat : undefined,
      eventTime: typeof item.eventTime === 'number' ? item.eventTime : undefined,
      path: typeof item.path === 'string' ? item.path : undefined,
      state: typeof item.state === 'string' ? item.state : undefined,
      via: typeof item.via === 'string' ? item.via : undefined,
      js: typeof item.js === 'boolean' ? item.js : undefined,
    });
  }
  out.sort((a, b) => b.at - a.at);
  return out;
}

/** Kalp atışı → durum. Bozuk/eksik dosya → null (çalışıyor hükmü verilmez). */
export function parseServiceStatus(raw: unknown): ServiceStatus | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let o: unknown;
  try {
    o = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObj(o)) return null;
  const at = typeof o.at === 'number' && Number.isFinite(o.at) ? o.at : 0;
  if (!at) return null;
  const path = o.path === 'listener' || o.path === 'session' ? o.path : 'none';
  return {
    v: typeof o.v === 'number' ? o.v : 1,
    at,
    pid: typeof o.pid === 'number' ? o.pid : 0,
    path,
    granted: o.granted === true,
    notificationAccess: o.notificationAccess === true,
    slotOwned: typeof o.slotOwned === 'boolean' ? o.slotOwned : null,
    enabled: o.enabled !== false,
    capture: o.capture === true,
    foreignPlaying: o.foreignPlaying === true,
    ...(typeof o.mediaPlaying === 'boolean' ? { mediaPlaying: o.mediaPlaying } : o.mediaPlaying === null ? { mediaPlaying: null } : {}),
    audioRoute: typeof o.audioRoute === 'string' && o.audioRoute ? o.audioRoute : 'unknown',
    ...(typeof o.privateOutput === 'boolean' ? { privateOutput: o.privateOutput } : {}),
    lastKeyAt: typeof o.lastKeyAt === 'number' ? o.lastKeyAt : 0,
    lastTriggerAt: typeof o.lastTriggerAt === 'number' ? o.lastTriggerAt : 0,
    lastComboAt: typeof o.lastComboAt === 'number' ? o.lastComboAt : 0,
    volEvents: typeof o.volEvents === 'number' ? o.volEvents : 0,
    error: typeof o.error === 'string' && o.error ? o.error : null,
  };
}

/** Kalp atışı taze mi? Servis öldüyse UI "çalışmıyor" der, tahmin etmez. */
export function isStatusFresh(status: ServiceStatus | null, now: number): boolean {
  if (!status) return false;
  return now - status.at <= STATUS_STALE_MS;
}

/** Native → JS eşleşme bildirimi payload'ı (`MEDIA_KEY_EVENT`). */
export type MediaKeyTrigger = {
  matched: true;
  keyCode: number;
  keyName: string;
  at: number;
};

/** Payload doğrulaması — bozuk/uzak olaylar dinlemeyi tetiklemez. */
export function parseTriggerPayload(v: unknown): MediaKeyTrigger | null {
  if (!isObj(v)) return null;
  if (v.matched !== true) return null;
  const keyCode = typeof v.keyCode === 'number' && Number.isInteger(v.keyCode) ? v.keyCode : null;
  if (keyCode === null) return null;
  return {
    matched: true,
    keyCode,
    keyName: typeof v.keyName === 'string' && v.keyName ? v.keyName : keyNameOf(keyCode),
    at: typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : 0,
  };
}
