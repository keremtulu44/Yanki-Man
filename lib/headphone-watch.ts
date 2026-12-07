/**
 * Pure event watcher used by the Android headphone-unplug privacy guard.
 * Kept free of Expo/React Native imports so its startup race is testable on Node.
 */
export const DEFAULT_HEADPHONE_POLL_MS = 500;

export interface NoisyEvent {
  at: number;
  kind?: string;
}

export interface IntervalScheduler {
  setInterval(callback: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

export interface HeadphoneWatchOptions {
  now?: () => number;
  scheduler?: IntervalScheduler;
}

const systemScheduler: IntervalScheduler = {
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: (id) => clearInterval(id as ReturnType<typeof setInterval>),
};

/**
 * Polls diagnostic events without racing an async baseline read against the
 * first interval tick. The timestamp watermark is captured synchronously at
 * registration; events written while the first read is in flight are still
 * recognized as new instead of being swallowed as the baseline.
 */
export function watchNoisyEvents(
  readEvents: () => Promise<{ events: readonly NoisyEvent[] }>,
  onUnplug: () => void,
  intervalMs = DEFAULT_HEADPHONE_POLL_MS,
  options: HeadphoneWatchOptions = {}
): () => void {
  const now = options.now ?? Date.now;
  const scheduler = options.scheduler ?? systemScheduler;
  // Native events carry millisecond timestamps. Starting one millisecond
  // earlier errs on the privacy-safe side for an event in the same ms.
  let lastSeenAt = now() - 1;
  const pollMs = Math.max(250, Math.round(Number.isFinite(intervalMs) ? intervalMs : DEFAULT_HEADPHONE_POLL_MS));
  let stopped = false;
  let busy = false;
  let timerId: unknown = null;

  const poll = async () => {
    if (stopped || busy) return;
    busy = true;
    try {
      const { events } = await readEvents();
      if (stopped) return;

      let newestAt = lastSeenAt;
      let sawNewNoisyEvent = false;
      for (const event of events) {
        if (!Number.isFinite(event.at)) continue;
        if (event.at > lastSeenAt && event.kind === 'noisy') sawNewNoisyEvent = true;
        if (event.at > newestAt) newestAt = event.at;
      }
      lastSeenAt = newestAt;

      if (sawNewNoisyEvent) {
        try {
          onUnplug();
        } catch {
          // A callback failure must not stop future polling.
        }
      }
    } catch {
      // A failed read leaves the watermark unchanged; the next poll can retry.
    } finally {
      busy = false;
    }
  };

  // Finish the first read before scheduling periodic polls. The captured
  // timestamp (not the first read's newest event) distinguishes new events
  // that arrive while this initial asynchronous read is in flight.
  void poll().finally(() => {
    if (!stopped && timerId === null) {
      timerId = scheduler.setInterval(() => void poll(), pollMs);
    }
  });

  return () => {
    if (stopped) return;
    stopped = true;
    if (timerId !== null) {
      scheduler.clearInterval(timerId);
      timerId = null;
    }
  };
}
