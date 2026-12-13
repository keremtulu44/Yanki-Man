/** Exercise real orchestration with a fake Android speech engine. */
import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  const calls: Array<{ text: string; voice?: string }> = [];
  let mode: 'done' | 'error-once' | 'pending' = 'done';
  let started: (() => void) | undefined;
  let holdStops = false;
  const stopResolvers: Array<() => void> = [];
  mock('expo-speech', {
    stop: async () => { if (holdStops) await new Promise<void>((resolve) => stopResolvers.push(resolve)); }, isSpeakingAsync: async () => false,
    getAvailableVoicesAsync: async () => [
      { identifier: 'tr-tr-x-z-network', name: 'Türkçe', language: 'tr-TR', requiresNetwork: true },
      { identifier: 'tr-tr-x-a-local', name: 'Türkçe', language: 'tr-TR', requiresNetwork: false },
      { identifier: 'tr-tr-misleading-local', name: 'Türkçe', language: 'tr-TR', requiresNetwork: true },
    ],
    speak: (text: string, opts: any) => {
      calls.push({ text, voice: opts.voice });
      started?.();
      if (mode === 'pending') return;
      if (mode === 'error-once') { mode = 'done'; setTimeout(() => opts.onError({ message: 'motor hatası' }), 0); }
      else setTimeout(() => opts.onDone(), 0);
    },
  });
  const { speak, speakSample, stopSpeaking, getTTSState } = require('../lib/tts') as typeof import('../lib/tts');
  assert.equal(await speak('Merhaba'), true);
  assert.equal(calls[0].voice, 'tr-tr-x-a-local');
  calls.length = 0;
  assert.equal(await speak('Tercih', { preferVoiceId: 'tr-tr-x-z-network' }), true);
  assert.equal(calls[0].voice, 'tr-tr-x-z-network');
  calls.length = 0;
  assert.equal(await speak('Eski Azure kimliği', { preferVoiceId: 'tr-TR-AhmetNeural' }), true);
  assert.equal(calls[0].voice, 'tr-tr-x-a-local');
  calls.length = 0; mode = 'error-once';
  assert.equal(await speak('Motor hatası'), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[1].voice, undefined);
  calls.length = 0;
  assert.equal(await speakSample(null, 1), true);
  assert.equal(calls.length, 1);
  calls.length = 0;
  assert.equal(await speakSample(null, 1, undefined, true), true);
  assert.equal(calls[0].voice, undefined, 'device-default preview must not force an enumerated voice');
  calls.length = 0; mode = 'pending';
  const ready = new Promise<void>((resolve) => { started = resolve; });
  const pending = speak('Durdurulacak');
  await ready;
  await stopSpeaking();
  assert.equal(await pending, false, 'speech stop without native callback must settle');
  assert.equal(getTTSState(), 'idle');
  assert.equal(calls.length, 1);
  mode = 'done'; started = undefined; calls.length = 0; holdStops = true;
  const first = speak('Birinci');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1);
  const second = speak('İkinci');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1, 'second stop waits for first stop');
  stopResolvers.shift()!();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1);
  assert.equal(calls.length, 0);
  stopResolvers.shift()!();
  assert.equal(await first, false);
  assert.equal(await second, true);
  assert.deepEqual(calls.map((entry) => entry.text), ['İkinci']);
  console.log('✓ Eşzamanlı durdur/konuş sıralaması');
  console.log('✓ Cihaz TTS: yerel öncelik, eski tercih, hata yedeği, önizleme, iptal');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
