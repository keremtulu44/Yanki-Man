/**
 * Yankı — sesli çalışma oturumu
 *
 * NE DEĞİL: sürekli 10 dakikalık kayıt DEĞİL, arka planda mikrofon açık
 * tutma DEĞİL, FGS yaşam döngüsü DEĞİL.
 *
 * NE: kullanıcı sesli bir tur başlattığında:
 *   1. dinleme gerçekten hazır olduğunda kısa bir "dinliyorum" sesi
 *   2. yanıt okunduktan sonra sınırlı takip penceresi veya kullanıcı seçerse sohbet oturumu
 *   3. kullanıcı konuşmazsa oturum kendiliğinden kapanır
 *
 * SINIRLAR:
 *  • Tek istek takip penceresi ayarlanabilir (0–15 sn).
 *  • Açık sohbet yalnız açık istekle çalışır ve sessizlikte (varsayılan 60 sn) kapanır.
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
  /** Tek istekten sonraki takip penceresi. 0 = kapalı. */
  followUpMs: number;
  /** Yanıt okunurken mikrofonu açık tutma (audio focus çakışması) */
  micDuringSpeech: boolean;
  /** Oturum içinde kullanıcı açıkça sohbet modunu açtı mı? */
  conversationIdleMs?: number;
}

export const FOLLOWUP_MIN_MS = 0;
export const FOLLOWUP_MAX_MS = 15_000;
export const FOLLOWUP_DEFAULT_MS = 12_000;
export const CONVERSATION_IDLE_DEFAULT_MS = 60_000;
export const CONVERSATION_IDLE_MAX_MS = 120_000;
/** Bounded Android recognizer/SCO route startup allowance; the configured listen window begins only after readiness. */
export const FOLLOWUP_START_TIMEOUT_MS = 8_000;

export function clampConversationIdle(ms: unknown): number {
  const n = Number(ms);
  if (!Number.isFinite(n)) return CONVERSATION_IDLE_DEFAULT_MS;
  return Math.max(10_000, Math.min(CONVERSATION_IDLE_MAX_MS, Math.round(n)));
}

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
  /** Takip süresi doldu ve mikrofon kapandı; çağıran kısa kapanış geri bildirimi verebilir. */
  onFollowUpExpired?: (kind: 'followup' | 'conversation') => void;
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
  let followUpReady = false;
  let conversationMode = false;

  const activeWindowMs = () => conversationMode
    ? clampConversationIdle(cfg.conversationIdleMs ?? CONVERSATION_IDLE_DEFAULT_MS)
    : clampFollowUp(cfg.followUpMs);

  const set = (phase: SessionPhase) => {
    state = { ...state, phase };
  };

  const clearFollowUp = () => {
    if (followUpHandle != null) {
      timer.clear(followUpHandle);
      followUpHandle = null;
    }
    followUpReady = false;
  };

  const armFollowUpExpiry = (ms: number) => {
    followUpHandle = timer.set(() => {
      followUpHandle = null;
      followUpReady = false;
      if (state.phase !== 'followup') return;
      try {
        events.onFollowUpClose?.();
      } finally {
        try {
          events.onFollowUpExpired?.(conversationMode ? 'conversation' : 'followup');
        } finally {
          end();
        }
      }
    }, ms);
  };

  const end = () => {
    if (state.phase === 'ended') return;
    clearFollowUp();
    set('ended');
    events.onEnded?.();
  };

  return {
    getState: (): SessionState => state,

    /** Kullanıcı mikrofona bastı (ilk tur) veya yanıttan sonra sözü kesti. */
    startListening(): void {
      clearFollowUp();
      set('listening');
    },

    /** Açık ve açıkça istenmiş bir sohbet oturumuna geç. */
    enableConversationMode(): boolean {
      if (state.phase === 'ended') return false;
      conversationMode = true;
      return true;
    },

    isConversationMode(): boolean {
      return conversationMode;
    },

    /** TTS'i fiziksel tetikle kesip mikrofonu yeniden açmak için phase claim'i. */
    interruptSpeaking(): boolean {
      if (state.phase !== 'speaking') return false;
      clearFollowUp();
      set('listening');
      return true;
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
      const ms = activeWindowMs();
      if (ms <= 0) {
        end();
        return;
      }
      state = { ...state, turns: state.turns + 1 };
      clearFollowUp();
      set('followup');
      try {
        events.onFollowUpOpen?.(ms);
      } catch (error) {
        // A failed microphone-open callback must not leave an unbounded session.
        try {
          events.onFollowUpClose?.();
        } catch {}
        end();
        throw error;
      }
      // SpeechRecognizer startup latency must not consume the user's full
      // listening window. Wait briefly for its ready event, then start the
      // configured window from that point.
      if (state.phase !== 'followup' || followUpReady) return;
      armFollowUpExpiry(FOLLOWUP_START_TIMEOUT_MS);
    },

    /** Native recognizer is ready; start the full configured follow-up window. */
    followUpListeningReady(): void {
      if (state.phase !== 'followup' || followUpReady) return;
      if (followUpHandle != null) timer.clear(followUpHandle);
      followUpHandle = null;
      followUpReady = true;
      events.onListeningReady?.('followup');
      armFollowUpExpiry(activeWindowMs());
    },

    /** Actual user speech began; stop the no-speech window and process the turn. */
    followUpSpeechStarted(): void {
      if (state.phase !== 'followup') return;
      clearFollowUp();
      set('listening');
    },

    /** Kullanıcı elle bitirdi (vazgeç / dur). */
    cancel(): void {
      if (state.phase === 'ended') return;
      clearFollowUp();
      try {
        events.onFollowUpClose?.();
      } finally {
        end();
      }
    },
  };
}

export type VoiceSession = ReturnType<typeof createVoiceSession>;

/**
 * Claim a finalized recognition result for one voice turn.
 * Text-only sends never call this, so they cannot inherit a follow-up session.
 */
export function beginVoiceTurn(session: VoiceSession): boolean {
  const phase = session.getState().phase;
  if (phase === 'listening' || phase === 'followup') {
    session.thinking();
    return true;
  }
  return phase === 'thinking';
}

/**
 * Speak one reply and only then open the bounded follow-up window.
 * A failed/stopped reply or a session cancelled while TTS is running fails
 * closed and never reopens the microphone.
 */
export async function completeVoiceReply(
  session: VoiceSession,
  speak: () => Promise<boolean>
): Promise<boolean> {
  if (session.getState().phase !== 'thinking') return false;

  session.speaking();
  let completed = false;
  try {
    completed = await speak();
  } catch {
    completed = false;
  }

  if (!completed || session.getState().phase !== 'speaking') {
    // A headset interruption explicitly moved the session back to listening.
    // Do not let the late TTS completion close that newly-opened microphone.
    if (session.getState().phase !== 'ended' && session.getState().phase !== 'listening') session.cancel();
    return false;
  }

  session.replyFinished();
  return true;
}
