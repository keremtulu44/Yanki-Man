import assert from 'node:assert/strict';
import { createVoiceProgress } from '../lib/voice-progress';

function fakeTimer() {
  let callback: (() => void) | null = null;
  let cleared = false;
  return {
    timer: {
      set: (fn: () => void, ms: number) => { assert.equal(ms, 1200); callback = fn; return 1; },
      clear: () => { cleared = true; callback = null; },
    },
    fire: () => { const fn = callback; callback = null; fn?.(); },
    wasCleared: () => cleared,
  };
}

async function main() {
  const fast = fakeTimer();
  let fastAnnouncements = 0;
  const fastProgress = createVoiceProgress(1200, () => { fastAnnouncements++; }, fast.timer);
  fastProgress.schedule('Web kaynaklarını kontrol ediyorum.');
  await fastProgress.finish();
  assert.equal(fast.wasCleared(), true);
  fast.fire();
  assert.equal(fastAnnouncements, 0, 'fast answer cancels pending status');

  const race = fakeTimer();
  const cancelled = createVoiceProgress(1200, () => { fastAnnouncements++; }, race.timer);
  cancelled.schedule('Bekle');
  race.fire();
  await cancelled.finish();
  assert.equal(fastAnnouncements, 0, 'finish before microtask prevents stale speech');

  const slow = fakeTimer();
  const messages: string[] = [];
  let complete!: () => void;
  const slowProgress = createVoiceProgress(1200, (message) => {
    messages.push(message);
    return new Promise<void>((resolve) => { complete = resolve; });
  }, slow.timer);
  let route = 'Yanıtını hazırlıyorum.';
  slowProgress.schedule(() => route);
  route = 'Web kaynaklarını kontrol ediyorum.';
  slow.fire();
  await Promise.resolve();
  assert.deepEqual(messages, ['Web kaynaklarını kontrol ediyorum.']);
  const finishing = slowProgress.finish();
  complete();
  await finishing;
  console.log('✓ Kısa işte sahte ilerleme yok; uzun işte gerçek durum tek kez duyurulur');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
