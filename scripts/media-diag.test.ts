/**
 * Headphone-unplug watcher startup/polling tests (pure JS, not a handset test).
 *
 * These exercise the same event watcher used by lib/media-diag.ts. They do not
 * verify Android broadcasts, speaker routing, or TTS stopping on a device.
 */
import { DEFAULT_HEADPHONE_POLL_MS, IntervalScheduler, watchNoisyEvents } from '../lib/headphone-watch';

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

function flushMicrotasks() {
  return new Promise<void>((resolve) => setImmediate(resolve));
}

async function main() {
  console.log('[headphone watcher — baseline race and polling interval]');
  let finishInitial: ((value: { events: { at: number; kind?: string }[] }) => void) | undefined;
  const initialRead = new Promise<{ events: { at: number; kind?: string }[] }>((resolve) => {
    finishInitial = resolve;
  });
  let reads = 0;
  let nextEvents: { at: number; kind?: string }[] = [];
  const readEvents = () => {
    reads++;
    return reads === 1 ? initialRead : Promise.resolve({ events: nextEvents });
  };

  let fireInterval = () => {};
  let hasInterval = false;
  let intervalMs: number | null = null;
  let cleared = false;
  const scheduler: IntervalScheduler = {
    setInterval(callback, ms) {
      fireInterval = callback;
      hasInterval = true;
      intervalMs = ms;
      return 'watcher-timer';
    },
    clearInterval(id) {
      cleared = id === 'watcher-timer';
      hasInterval = false;
      fireInterval = () => {};
    },
  };

  let unplugged = 0;
  const stop = watchNoisyEvents(readEvents, () => unplugged++, undefined, {
    now: () => 1000,
    scheduler,
  });

  check(!hasInterval, 'periodic polling waits for the initial async read');
  finishInitial?.({
    // Old event stays historical, but the unplug at registration time is not
    // swallowed just because it arrived while the initial read was in flight.
    events: [
      { at: 1000, kind: 'noisy' },
      { at: 900, kind: 'noisy' },
    ],
  });
  await flushMicrotasks();
  check(unplugged === 1, 'new noisy event in the baseline read is delivered once');
  check(intervalMs === DEFAULT_HEADPHONE_POLL_MS && intervalMs === 500, 'default polling interval is 500 ms');

  nextEvents = [
    { at: 1000, kind: 'noisy' },
    { at: 1001, kind: 'media' },
  ];
  fireInterval();
  await flushMicrotasks();
  check(unplugged === 1, 'existing noisy event is not replayed by a later poll');

  nextEvents = [{ at: 1002, kind: 'noisy' }];
  fireInterval();
  await flushMicrotasks();
  check(unplugged === 2, 'a subsequent new noisy event is delivered');

  stop();
  check(cleared, 'cleanup clears the interval');
  check(!hasInterval, 'cleanup disables future polling');

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
