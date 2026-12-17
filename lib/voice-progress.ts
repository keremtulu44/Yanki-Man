/** Delay truthful voice progress until work has actually taken long enough. */
export interface VoiceProgressTimer {
  set: (fn: () => void, ms: number) => any;
  clear: (handle: any) => void;
}

export function createVoiceProgress(
  delayMs: number,
  announce: (message: string) => Promise<unknown> | unknown,
  timer: VoiceProgressTimer = { set: (fn, ms) => setTimeout(fn, ms), clear: (handle) => clearTimeout(handle) },
) {
  let handle: any = null;
  let done = false;
  let announcement: Promise<unknown> | null = null;

  return {
    schedule(message: string | (() => string)) {
      if (done || handle != null || announcement) return;
      handle = timer.set(() => {
        handle = null;
        if (done) return;
        announcement = Promise.resolve().then(() => {
          if (!done) return announce(typeof message === 'function' ? message() : message);
        });
        // The caller observes and logs/report errors through its own announce fn.
        void announcement.catch(() => {});
      }, Math.max(0, delayMs));
    },
    async finish() {
      done = true;
      if (handle != null) {
        timer.clear(handle);
        handle = null;
      }
      if (announcement) await announcement.catch(() => {});
    },
  };
}
