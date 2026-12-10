/**
 * Yankı — medya tuşu durum makinesi SENARYO MODELİ (saf JS, RN'siz)
 *
 * ── NE BU ─────────────────────────────────────────────────────────────
 * `android-native/YankiMediaService.handleKey` + `captureState` +
 * `flushBuffered` mantığının BİREBİR portu. Amaç cihaz olmadan senaryo
 * testi: pencere, aile eşleşmesi, yabancı tuş kesmesi, yankı koruması,
 * hold jesti, yakalama sayacı, müzik çalarken yol davranışı —
 * `scripts/media-key-scenarios.test.ts` bunları burada koşturur.
 *
 * ── SÖZLEŞME ──────────────────────────────────────────────────────────
 * • Zamanlayıcılar gerçek zaman yerine `advanceTo(t)` ile sürülür:
 *   expiry (pencere) ve holdFire native'deki gibi olay zamanına göre
 *   çalıştırılır (sıra: önce at, sonra eventTime).
 * • `consumed=false` → olay akışa bırakıldı (dinleyici yolunda sistem
 *   iletir); `consumed=true` → tüketildi.
 * • Yankı koruması modellenir: flush sonrası yeniden gönderilen olay
 *   dinleyiciye geri geldiğinde `pendingResend` tutar, sayıma girmez.
 *
 * ⚠ Native değişirse bu port da değişmelik — ikisi birlikte güncellenir
 * (native yorumu ile bu dosyanın başlığı referans taşır).
 */

export type KeyAction = 'down' | 'up';

export type MachineKey = {
  code: number;
  action: KeyAction;
  /** repeatCount > 0 → basılı tutma tekrarı */
  repeat?: number;
  eventTime: number;
  downTime?: number;
};

export type MachineConfig = {
  enabled: boolean;
  capture: boolean;
  triggerCode: number;
  taps: number;
  windowMs: number;
  holdMs: number;
  /** yol A (session + bildirim erişimi) kurulu mu — flush yolu buna bağlı */
  sessionActive: boolean;
  /** birincil yol dinleyici mi (değilse session) */
  listenerPath: boolean;
};

export type KeyOutcome = {
  /** true → olay tüketildi (müziğe gitmedi); false → akışa bırakıldı */
  consumed: boolean;
  /** logEvent'e yazılan durum (yalnız birincil yol) */
  state?: string;
  /** bu olay eşleşmeyi tetikledi mi */
  fired: boolean;
  /** session yolunda yabancı çalara iletilen olay sayısı */
  forwarded: number;
};

/** Native `MIDDLE_KEYS` — tetik aileden biriyken tüm aile sayılır. */
export const MIDDLE_KEYS = [79, 85, 126, 127];

const UP_NONE = 0;
const UP_CONSUME = 1;
const UP_PASS = 2;

type Scheduled = { at: number; kind: 'expiry' | 'hold'; seq: number };

export class MediaKeyMachine {
  private cfg: MachineConfig;

  /* tuş durum makinesi (native: yalnız worker) */
  private buffered: MachineKey[] = [];
  private pressCount = 0;
  private upAfter = UP_NONE;
  private pendingResend = new Set<string>();
  private timerSeq = 0;
  private timers: Scheduled[] = [];
  private now = 0;

  /* yakalama teşhis sayacı (native `captureState` aynası) */
  private capCount = 0;
  private capLastDownAt = 0;

  /** eşleşme kayıtları — senaryo iddiası bunlara bakar */
  readonly fires: { code: number; at: number }[] = [];
  /** session yolunda çalara iletilen olaylar */
  readonly forwarded: MachineKey[] = [];
  /** akışa bırakılan taze olaylar (dinleyici → sistem) */
  readonly passed: MachineKey[] = [];
  /** flush sonrası yeniden gönderilen, yankı bekleyen olaylar */
  readonly echoes: MachineKey[] = [];

  constructor(cfg: MachineConfig) {
    this.cfg = { ...cfg };
  }

  /** Yapılandırma değişimi (keymap.json yeniden okundu) — native `loadConfig` aynası. */
  reconfigure(patch: Partial<MachineConfig>): void {
    this.cfg = { ...this.cfg, ...patch };
    this.timers = this.timers.filter((t) => t.kind !== 'hold');
    this.capCount = 0;
    this.capLastDownAt = 0;
  }

  /** Zamanı ileri sar; dolan expiry/hold zamanlayıcılarını native sırasıyla çalıştır. */
  advanceTo(t: number): void {
    for (;;) {
      const due = this.timers
        .filter((x) => x.at <= t)
        .sort((a, b) => a.at - b.at || a.seq - b.seq)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.now = Math.max(this.now, due.at);
      if (due.kind === 'expiry') this.flushBuffered();
      else this.onHoldFired();
    }
    this.now = Math.max(this.now, t);
  }

  /** Senaryo gözlemi: bekleyen zamanlayıcı var mı (pencere/hold açık). */
  get pendingTimers(): number {
    return this.timers.length;
  }

  /** Yankı kümesi boyutu (purge öncesi birikim gözlemi). */
  get pendingEchoCount(): number {
    return this.pendingResend.size;
  }

  /* ── native eşleri ─────────────────────────────────────────────── */

  private matchesTrigger(code: number): boolean {
    const t = this.cfg.triggerCode;
    return code === t || (MIDDLE_KEYS.includes(t) && MIDDLE_KEYS.includes(code));
  }

  private rkeyOf(k: MachineKey): string {
    return `${k.code}:${k.action === 'down' ? 0 : 1}:${k.eventTime}`;
  }

  /** Yol A: iletim + tüket. Yol B: `consumed=false` = sistem iletir. */
  private pass(ev: MachineKey): KeyOutcome {
    if (!this.cfg.listenerPath) {
      this.forwarded.push(ev);
      return { consumed: true, fired: false, forwarded: 1 };
    }
    this.passed.push(ev);
    return { consumed: false, fired: false, forwarded: 0 };
  }

  handleKey(ev: MachineKey): KeyOutcome {
    this.now = Math.max(this.now, ev.eventTime);
    const primary = this.cfg.listenerPath;

    // 1) yankı koruması — dinleyici yolunda kayıt silinmez (native aynası)
    const rkey = this.rkeyOf(ev);
    if (this.pendingResend.has(rkey)) {
      if (this.cfg.listenerPath) return { consumed: false, fired: false, forwarded: 0 };
      this.pendingResend.delete(rkey);
      this.forwarded.push(ev);
      return { consumed: true, fired: false, forwarded: 1 };
    }

    // 3) kapalı / yakalama modu — sayaç yalnız teşhis, pass değişmez
    if (!this.cfg.enabled || this.cfg.capture) {
      const state = this.captureState(ev);
      const out = this.pass(ev);
      return primary ? { ...out, state } : out;
    }

    // 5) tetik dışı tuş
    if (!this.matchesTrigger(ev.code)) {
      if (this.pressCount > 0 && this.cfg.holdMs === 0) {
        this.cancelTimer('expiry');
        this.flushBuffered();
      }
      const out = this.pass(ev);
      return primary ? { ...out, state: 'pass' } : out;
    }

    // 6) tetik tuşu (orta tuş ailesi)
    if (ev.action === 'down') {
      if ((ev.repeat ?? 0) > 0) {
        if (this.upAfter === UP_CONSUME) {
          return { consumed: true, fired: false, forwarded: 0, state: primary ? 'match' : undefined };
        }
        if (this.pressCount > 0) {
          this.buffered.push(ev);
          return {
            consumed: true,
            fired: false,
            forwarded: 0,
            state: primary ? `count ${this.pressCount}/${this.cfg.taps}` : undefined,
          };
        }
        const out = this.pass(ev);
        return primary ? { ...out, state: 'pass' } : out;
      }
      if (this.upAfter === UP_CONSUME) this.upAfter = UP_NONE;

      if (this.cfg.holdMs > 0) {
        // JEST: basılı tutma — eşik dolunca tetikle, kısa basış akışa
        this.cancelTimer('expiry');
        this.buffered.push(ev);
        this.pressCount = 1;
        this.setTimer('hold', ev.eventTime + this.cfg.holdMs);
        return { consumed: true, fired: false, forwarded: 0, state: primary ? 'hold' : undefined };
      }

      this.buffered.push(ev);
      this.pressCount++;
      if (this.pressCount >= this.cfg.taps) {
        this.cancelTimer('expiry');
        this.buffered = [];
        this.pressCount = 0;
        this.upAfter = UP_CONSUME;
        this.fires.push({ code: ev.code, at: ev.eventTime });
        return { consumed: true, fired: true, forwarded: 0, state: primary ? 'match' : undefined };
      }
      this.setTimer('expiry', ev.eventTime + this.cfg.windowMs);
      return {
        consumed: true,
        fired: false,
        forwarded: 0,
        state: primary ? `count ${this.pressCount}/${this.cfg.taps}` : undefined,
      };
    }

    /* ACTION_UP */
    if (this.cfg.holdMs > 0) {
      this.cancelTimer('hold');
      if (this.upAfter === UP_CONSUME) {
        this.upAfter = UP_NONE;
        return { consumed: true, fired: false, forwarded: 0, state: primary ? 'match' : undefined };
      }
      if (this.pressCount > 0) {
        // eşik dolmadan bırakıldı → kısa basış normal akışa
        this.buffered.push(ev);
        this.flushBuffered();
        return { consumed: true, fired: false, forwarded: 0, state: primary ? 'forward' : undefined };
      }
      const out = this.pass(ev);
      return primary ? { ...out, state: 'pass' } : out;
    }
    if (this.upAfter === UP_CONSUME) {
      this.upAfter = UP_NONE;
      return { consumed: true, fired: false, forwarded: 0, state: primary ? 'match' : undefined };
    }
    if (this.upAfter === UP_PASS) {
      this.upAfter = UP_NONE;
      const out = this.pass(ev);
      return primary ? { ...out, state: 'forward' } : out;
    }
    if (this.pressCount > 0) {
      this.buffered.push(ev);
      return {
        consumed: true,
        fired: false,
        forwarded: 0,
        state: primary ? `count ${this.pressCount}/${this.cfg.taps}` : undefined,
      };
    }
    const out = this.pass(ev);
    return primary ? { ...out, state: 'pass' } : out;
  }

  /**
   * Flush sonrası yankıların dinleyiciye geri gelişi (native: sistem
   * `false` deyince olay normal akışa düşer; kayıt silinmez).
   */
  deliverEchoes(): KeyOutcome[] {
    const pending = this.echoes.splice(0, this.echoes.length);
    return pending.map((ev) => {
      if (this.pendingResend.has(this.rkeyOf(ev)) && this.cfg.listenerPath) {
        return { consumed: false, fired: false, forwarded: 0 };
      }
      return { consumed: false, fired: false, forwarded: 0 };
    });
  }

  /** Native `captureState` birebir. */
  private captureState(ev: MachineKey): string {
    if (!this.cfg.capture) return 'disabled';
    const family = this.matchesTrigger(ev.code);
    if (!family) {
      // ayna: gerçek makine tetik-dışı olayla sayımı keser (hold modunda dokunulmaz)
      if (this.cfg.holdMs === 0 && this.capCount > 0) {
        this.capCount = 0;
        this.capLastDownAt = 0;
      }
      return 'capture';
    }
    if (this.cfg.holdMs > 0) {
      if (ev.action === 'up') {
        const dur = Math.max(0, ev.eventTime - (ev.downTime ?? ev.eventTime));
        return dur >= this.cfg.holdMs ? `capture hold ${dur}ms match` : `capture hold ${dur}ms`;
      }
      return 'capture hold';
    }
    if (ev.action !== 'down' || (ev.repeat ?? 0) > 0) {
      return this.capCount > 0 ? `capture ${this.capCount}/${this.cfg.taps}` : 'capture';
    }
    const t = ev.eventTime;
    const prev = this.capLastDownAt;
    const inWindow = prev !== 0 && t - prev <= this.cfg.windowMs;
    this.capCount = inWindow ? this.capCount + 1 : 1;
    this.capLastDownAt = t;
    if (this.capCount >= this.cfg.taps) {
      this.capCount = 0; // capLastDownAt korunur (aralık görünür kalsın)
      return `capture match ${this.cfg.taps}/${this.cfg.taps}`;
    }
    const gap = !inWindow && prev !== 0 ? ` (önceki +${t - prev}ms)` : '';
    return `capture ${this.capCount}/${this.cfg.taps}${gap}`;
  }

  private setTimer(kind: 'expiry' | 'hold', at: number): void {
    this.cancelTimer(kind);
    this.timerSeq++;
    this.timers.push({ at, kind, seq: this.timerSeq });
  }

  private cancelTimer(kind: 'expiry' | 'hold'): void {
    this.timers = this.timers.filter((t) => t.kind !== kind);
  }

  private onHoldFired(): void {
    // native holdFire: eşik doldu → buffered temizlenir, match + fireMatch
    const code = this.buffered[0]?.code ?? this.cfg.triggerCode;
    this.buffered = [];
    this.pressCount = 0;
    this.upAfter = UP_CONSUME;
    this.fires.push({ code, at: this.now });
  }

  /** Native `flushBuffered` aynası. */
  private flushBuffered(): void {
    const events = [...this.buffered];
    this.buffered = [];
    this.pressCount = 0;
    const lastWasDown = events[events.length - 1]?.action === 'down';
    this.upAfter = lastWasDown ? UP_PASS : UP_NONE;

    for (const e of events) {
      if (this.cfg.sessionActive) {
        this.forwarded.push(e);
      } else {
        // yeniden gönder → sistem → bize geri (yankı); sayıma girmesin
        this.pendingResend.add(this.rkeyOf(e));
        this.echoes.push(e);
      }
    }
  }
}
