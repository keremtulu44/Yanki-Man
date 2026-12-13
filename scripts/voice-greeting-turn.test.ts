import { runVoiceGreetingTurn } from '../lib/voice-greeting-turn';

function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}

async function main() {
  const events: string[] = [];
  const success = await runVoiceGreetingTurn({
    greeting: 'Buradayım.',
    isCurrent: () => true,
    speak: async (text) => { events.push(`speak:${text}`); return true; },
    listen: async () => { events.push('listen'); },
  });
  assert(success, 'Başarılı karşılama turu tamamlanmalı');
  assert(events.join('|') === 'speak:Buradayım.|listen', 'Mikrofon, karşılama tamamlandıktan sonra açılmalı');

  let listenedAfterFailure = false;
  const failed = await runVoiceGreetingTurn({
    greeting: 'Buradayım.',
    isCurrent: () => true,
    speak: async () => false,
    listen: async () => { listenedAfterFailure = true; },
  });
  assert(!failed && !listenedAfterFailure, 'TTS hatası mikrofonu açmamalı');
  const rejectedSpeech = await runVoiceGreetingTurn({
    greeting: 'Buradayım.',
    isCurrent: () => true,
    speak: async () => { throw new Error('TTS beklenmedik hata'); },
    listen: async () => { listenedAfterFailure = true; },
  });
  assert(!rejectedSpeech && !listenedAfterFailure, 'Reddedilen TTS promise mikrofonu açmamalı');

  let releaseSpeech!: (result: boolean) => void;
  const pendingSpeech = new Promise<boolean>((resolve) => { releaseSpeech = resolve; });
  let current = true;
  let listenedAfterCancel = false;
  const cancelledTurn = runVoiceGreetingTurn({
    greeting: 'Dinliyorum.',
    isCurrent: () => current,
    speak: async () => pendingSpeech,
    listen: async () => { listenedAfterCancel = true; },
  });
  current = false;
  releaseSpeech(true);
  const cancelled = await cancelledTurn;
  assert(!cancelled && !listenedAfterCancel, 'TTS sürerken iptal edilirse geç tamamlanma mikrofonu açmamalı');

  const silent = await runVoiceGreetingTurn({
    greeting: '  ',
    isCurrent: () => true,
    speak: async () => { throw new Error('Boş karşılama TTS çağırmamalı'); },
    listen: async () => { events.push('listen-without-greeting'); },
  });
  assert(silent && events.includes('listen-without-greeting'), 'Karşılama devre dışıysa doğrudan dinleme başlamalı');

  let staleListened = false;
  const stale = await runVoiceGreetingTurn({
    greeting: 'Eski tetik.',
    isCurrent: () => false,
    speak: async () => { throw new Error('Eski tetik TTS başlatmamalı'); },
    listen: async () => { staleListened = true; },
  });
  assert(!stale && !staleListened, 'Eski tetik TTS veya mikrofon başlatmamalı');

  console.log('✓ karşılama → dinleme sırası; TTS hatası, iptal ve eski tetikte mikrofon fail-closed');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
