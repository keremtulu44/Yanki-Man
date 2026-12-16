/** Exercise real orchestration with a fake Android speech engine. */
import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  const calls: Array<{ text: string; voice?: string }> = [];
  let stopCalls = 0;
  let voiceListCalls = 0;
  let mode: 'done' | 'error-once' | 'pending' = 'done';
  let started: (() => void) | undefined;
  let holdStops = false;
  const stopResolvers: Array<() => void> = [];
  mock('expo-speech', {
    stop: async () => { stopCalls += 1; if (holdStops) await new Promise<void>((resolve) => stopResolvers.push(resolve)); }, isSpeakingAsync: async () => false,
    getAvailableVoicesAsync: async () => {
      voiceListCalls += 1;
      return [
        { identifier: 'tr-tr-x-z-network', name: 'Türkçe', language: 'tr-TR', requiresNetwork: true },
        { identifier: 'tr-tr-x-a-local', name: 'Türkçe', language: 'tr-TR', requiresNetwork: false },
        { identifier: 'tr-tr-misleading-local', name: 'Türkçe', language: 'tr-TR', requiresNetwork: true },
      ];
    },
    speak: (text: string, opts: any) => {
      calls.push({ text, voice: opts.voice });
      started?.();
      if (mode === 'pending') return;
      if (mode === 'error-once') { mode = 'done'; setTimeout(() => opts.onError({ message: 'motor hatası' }), 0); }
      else setTimeout(() => opts.onDone(), 0);
    },
  });
  const { speak, speakSample, stopSpeaking, getTTSState, getTurkishVoices } = require('../lib/tts') as typeof import('../lib/tts');
  assert.equal(await speak('Merhaba'), true);
  assert.equal(stopCalls, 0, 'idle TTS must not wait for redundant native stop calls');
  assert.equal(voiceListCalls, 1, 'first utterance loads and caches the installed voice list');
  assert.equal(calls[0].voice, 'tr-tr-x-a-local');
  calls.length = 0;
  assert.equal(await speak('Tercih', { preferVoiceId: 'tr-tr-x-z-network' }), true);
  assert.equal(voiceListCalls, 1, 'subsequent replies reuse the recent voice list');
  assert.equal(calls[0].voice, 'tr-tr-x-z-network');
  const refreshedVoices = await getTurkishVoices();
  assert.equal(refreshedVoices.length, 3);
  assert.equal(voiceListCalls, 2, 'the voice settings API can still force a fresh device scan');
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
  mode = 'done'; started = undefined; calls.length = 0; holdStops = true; stopCalls = 0;
  const stopping = stopSpeaking();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1, 'explicit stop reaches the native engine');
  const first = speak('Birinci');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1);
  const second = speak('İkinci');
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(stopResolvers.length, 1, 'new speech waits for the in-flight stop without queueing another');
  stopResolvers.shift()!();
  await stopping;
  assert.equal(await first, false);
  assert.equal(await second, true);
  assert.equal(stopCalls, 1, 'one pending stop is enough before the newest utterance');
  assert.deepEqual(calls.map((entry) => entry.text), ['İkinci']);
  console.log('✓ Eşzamanlı durdur/konuş sıralaması ve gereksiz native stop atlanması');
  console.log('✓ Cihaz TTS: yerel öncelik, eski tercih, hata yedeği, önizleme, iptal');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
