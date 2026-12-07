/**
 * Yankı — sesli çalışma oturumu
 *
 * NE DEĞİL: sürekli 10 dakikalık kayıt DEĞİL, arka planda mikrofon açık
 * tutma DEĞİL, FGS yaşam döngüsü DEĞİL.
 *
 * NE: kullanıcı sesli bir tur başlattığında:
 *   1. dinleme gerçekten hazır olduğunda kısa bir "dinliyorum" sesi
 *   2. yanıt okunduktan sonra SINIRLI bir takip penceresi
 *   3. kullanıcı konuşmazsa oturum kendiliğinden kapanır
 *
 * SINIRLAR (kullanıcı şartları):
 *  • Takip penceresi ayarlanabilir (0–15 sn), sınırsız dinleme YOK.
 *  • Gereksiz kayıt yok: pencere dolunca mikrofon kapanır.
 *  • Kulaklık koparsa özel yanıt hoparlörden sürmez (bkz. lib/audio-route).
 *  • TTS'in kendi sesi komut sayılmaz (bkz. lib/ai-parse → isEcho).
 *
 * DÜRÜST NOT: bu dosya DURUM MAKİNESİ ve karar mantığıdır. Gerçek mikrofon
 * açma/kapama çağıran tarafta (`lib/speech.ts`) yapılır. Cihazda
 * doğrulanmadı: takip penceresi süresince tanıyıcının gerçekten açık
 * kaldığı ve süre sonunda kapandığı.
 */

export type SessionPhase =
  /** Mikrofon kapalı */
  | 'idle'
  /** Kullanıcı konuşuyor (ilk tur) */
  | 'listening'
  /** Yanıt işleniyor */
  | 'thinking'
  /** Yanıt okunuyor */
  | 'speaking'
  /** Takip penceresi: kullanıcı devam edebilir */
  | 'followup'
  /** Pencere kapandı, oturum bitti */
  | 'ended';

export interface SessionConfig {
  /** Takip penceresi (ms). 0 = takip yok. Üst sınır FOLLOWUP_MAX_MS. */
  followUpMs: number;
  /** Yanıt okunurken mikrofonu açık tutma (audio focus çakışması) */
  micDuringSpeech: boolean;
}

export const FOLLOWUP_MIN_MS = 0;
export const FOLLOWUP_MAX_MS = 15_000;
export const FOLLOWUP_DEFAULT_MS = 5_000;

export function clampFollowUp(ms: unknown): number {
  const n = Number(ms);
  if (!Number.isFinite(n)) return FOLLOWUP_DEFAULT_MS;
  return Math.max(FOLLOWUP_MIN_MS, Math.min(FOLLOWUP_MAX_MS, Math.round(n)));
}

export interface SessionState {
  phase: SessionPhase;
  /** Bu oturumda kaç tur yapıldı */
  turns: number;
}

export interface SessionEvents {
  /** Dinleme gerçekten başladı → kısa bip/click çal (ilk tur ve takip) */
  onListeningReady?: (kind: 'first' | 'followup') => void;
  /** Takip penceresi açıldı; çağıran mikrofonu açar */
  onFollowUpOpen?: (ms: number) => void;
  /** Pencere kapandı; çağıran mikrofonu KAPATIR */
  onFollowUpClose?: () => void;
  /** Oturum bitti */
  onEnded?: () => void;
}

/**
 * Oturum yöneticisi.
 *
 * Sınıf yerine kapanış (closure) kullanıldı: React state'iyle çakışmasın
 * ve testte zaman enjekte edilebilsin.
 */
export function createVoiceSession(
  cfg: SessionConfig,
  events: SessionEvents = {},
  timer: { set: (fn: () => void, ms: number) => any; clear: (h: any) => void } = {
    set: (fn, ms) => setTimeout(fn, ms),
    clear: (h) => clearTimeout(h),
  }
) {
  let state: SessionState = { phase: 'idle', turns: 0 };
  let followUpHandle: any = null;

  const set = (phase: SessionPhase) => {
    state = { ...state, phase };
  };

  const clearFollowUp = () => {
    if (followUpHandle != null) {
      timer.clear(followUpHandle);
      followUpHandle = null;
    }
  };

  const end = () => {
    clearFollowUp();
    set('ended');
    events.onEnded?.();
  };

  return {
    getState: (): SessionState => state,

    /** Kullanıcı mikrofona bastı (ilk tur). */
    startListening(): void {
      clearFollowUp();
      set('listening');
      state = { ...state, turns: state.turns };
    },

    /** Tanıyıcı GERÇEKTEN hazır olduğunda çağrılır → kısa başlangıç sesi. */
    listeningReady(kind: 'first' | 'followup' = state.turns === 0 ? 'first' : 'followup'): void {
      if (state.phase !== 'listening') return;
      events.onListeningReady?.(kind);
    },

    /** Kullanıcı konuştu, istek işleniyor. */
    thinking(): void {
      clearFollowUp();
      set('thinking');
    },

    /** Yanıt sesli okunuyor. */
    speaking(): void {
      set('speaking');
    },

    /**
     * Yanıt okundu. Takip penceresini aç (ayarlıysa) veya bitir.
     * Kullanıcı konuşmazsa pencere dolunca oturum KAPANIR.
     */
    replyFinished(): void {
      const ms = clampFollowUp(cfg.followUpMs);
      if (ms <= 0) {
        end();
        return;
      }
      state = { ...state, turns: state.turns + 1 };
      set('followup');
      events.onFollowUpOpen?.(ms);
      clearFollowUp();
      followUpHandle = timer.set(() => {
        followUpHandle = null;
        if (state.phase !== 'followup') return;
        // Kullanıcı konuşmadı → mikrofon kapanır, oturum biter.
        events.onFollowUpClose?.();
        end();
      }, ms);
    },

    /** Takip penceresinde kullanıcı konuşmaya başladı. */
    followUpSpeechStarted(): void {
      if (state.phase !== 'followup') return;
      clearFollowUp();
      set('listening');
      events.onListeningReady?.('followup');
    },

    /** Kullanıcı elle bitirdi (vazgeç / dur). */
    cancel(): void {
      clearFollowUp();
      events.onFollowUpClose?.();
      end();
    },
  };
}
