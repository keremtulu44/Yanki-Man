/** Foreground-only observer speech coordination; no speaker fallback for automatic TTS. */
export interface ObserverAlertContext {
  query: string;
  oldValue: string | null;
  newValue: string;
  summary: string;
  sourceUrl?: string;
  measurementAt?: number;
  spokenAt: number;
}

export interface ObserverDeliveryEnvironment {
  privateOutput: () => Promise<boolean>;
  mediaPlaying: () => Promise<boolean | null>;
  pause: () => Promise<boolean>;
  resume: () => Promise<boolean>;
  speak: (text: string) => Promise<boolean>;
  interrupted: () => boolean | Promise<boolean>;
}

export async function deliverObserverAlert(text: string, env: ObserverDeliveryEnvironment): Promise<{ spoken: boolean; paused: boolean; resumed: boolean }> {
  const result = { spoken: false, paused: false, resumed: false };
  try {
    if (await env.interrupted() || !await env.privateOutput()) return result;
    const playing = await env.mediaPlaying();
    if (playing === null) return result;
    if (playing) {
      if (!await env.pause()) return result;
      result.paused = true;
    }
    if (await env.interrupted() || !await env.privateOutput()) return result;
    result.spoken = await env.speak(text);
    if (result.spoken && !await env.privateOutput()) result.spoken = false;
    return result;
  } catch { return result; } finally {
    if (result.paused) {
      try {
        if (!await env.interrupted() && await env.privateOutput() && await env.mediaPlaying() === false) result.resumed = await env.resume();
      } catch { /* No automatic resume if interruption, output, or playback cannot be verified. */ }
    }
  }
}

export async function observerFollowUpAllowed(permission: () => Promise<boolean>, recognition: () => Promise<boolean>, interrupted: () => boolean | Promise<boolean>): Promise<boolean> {
  try { return await permission() && await recognition() && !await interrupted(); } catch { return false; }
}

export function observerFollowUpQuestion(input: string, context: ObserverAlertContext | null, now = Date.now()): boolean {
  if (!context || now - context.spokenAt > 10 * 60_000) return false;
  const text = input.toLocaleLowerCase('tr-TR').trim().replace(/[?.!]+$/g, '');
  return /^(neden|niye|bu ne demek|bu ne anlama geliyor|kaynak ne|kaynağı ne|kaynagi ne|neden değişti|neden degisti|neden yükseldi|neden yukseldi|neden düştü|neden dustu|bunu açıkla|bunu acikla|daha fazla bilgi)$/.test(text);
}
