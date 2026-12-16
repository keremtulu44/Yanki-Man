import assert from 'node:assert/strict';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  let actions: any[] = [];
  let ttsEnabled = false;
  let speechResult = false;
  let speechThrows = false;
  let outcome: any;
  let contextReads = 0;
  let delivery: 'notification' | 'headphone_voice' | undefined;
  let privateOutput: boolean | undefined;
  let statusAt = Date.now();
  let permission = 'granted';
  let notificationId = 'notification-id';
  let notifications = 0;
  let speechCalls = 0;
  let city = '';
  let weatherAvailable = true;
  const weatherPrompts: string[] = [];
  mock('../lib/storage', {
    getRoutine: async () => ({ id: 'r1', name: 'Test', description: 'Deneme', actions, delivery }),
    getChatHistory: async () => { contextReads++; return []; },
    getMemories: async () => { contextReads++; return []; },
    updateRoutineAfterRun: async (_id: string, result: unknown, strict: boolean) => { assert.equal(strict, true); outcome = result; },
  });
  mock('../lib/apiwrapper', { chatWithYanki: async (messages: { content: string }[], options: { tag: string }) => {
    if (options.tag === 'routine-weather') {
      if (!weatherAvailable) return 'not json';
      return JSON.stringify({ location: city, temperature: 18, unit: '°C', condition: 'parçalı bulutlu', timestamp: new Date().toISOString(), sourceUrl: 'https://example.org/weather' });
    }
    if (options.tag === 'routine-weather-summary') weatherPrompts.push(messages[1].content);
    return 'özet';
  } });
  mock('expo-notifications', { getPermissionsAsync: async () => ({ status: permission }), scheduleNotificationAsync: async () => { notifications++; return notificationId; } });
  mock('../lib/keymap', { readServiceStatus: async () => ({ status: { at: statusAt, audioRoute: 'bluetooth', privateOutput }, fileFound: true }) });
  mock('../lib/tts', { speak: async () => { speechCalls++; if (speechThrows) throw new Error('engine failed'); return speechResult; } });
  mock('../lib/research', { createResearchJob: async () => ({ id: 'research-1' }) });
  mock('../lib/telegram', { sendTelegramMessage: async () => {} });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: ttsEnabled, weatherLocation: city }) });
  const { runRoutineNow } = require('../lib/automation') as typeof import('../lib/automation');
  actions = [{ type: 'speak', content: 'deneme' }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /kapalı/);
  ttsEnabled = true;
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /tamamlanamadı/);
  speechResult = true;
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'completed');
  actions = [{ type: 'notify', content: 'deneme' }, { type: 'unknown' }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'partial');
  assert.match(outcome.error, /Desteklenmeyen/);
  actions = [{ type: 'summary', content: 'Hava durumu ve ne giyeyim' }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /Hava kaynağı/);
  assert.equal(contextReads, 0, 'weather routines must not access personal context');
  actions = [{ type: 'summary', content: 'Yarın hava nasıl?' }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.equal(contextReads, 0, 'short weather phrasing must not expose personal context either');
  actions = [{ type: 'summary', content: 'Genel bir özet' }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /açık izin/);
  assert.equal(contextReads, 0, 'legacy and ambiguous summaries cannot silently read private context');
  const { validateFeatureParams } = require('../lib/feature-capabilities') as typeof import('../lib/feature-capabilities');
  const personalRoutineParams = { name: 'Genel özet', trigger: { type: 'time', time: '20:00' }, delivery: 'notification', content: 'Genel bir özet', action: 'summary' };
  assert.equal(validateFeatureParams('routine.create', personalRoutineParams, Date.now()).ok, false, 'personal-summary routine cannot be created without explicit consent');
  assert.equal(validateFeatureParams('routine.create', { ...personalRoutineParams, includePersonalContext: true }, Date.now()).ok, true, 'explicit consent permits routine creation');
  actions = [{ type: 'summary', content: 'Sohbet özeti', includePersonalContext: true }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'completed');
  assert.equal(contextReads, 2, 'explicit personal-context consent permits the requested summary');
  actions = [{ type: 'summary', content: 'Hava durumu', includePersonalContext: true }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.equal(contextReads, 2, 'weather guard applies even with personal-context consent');
  city = 'Kayseri';
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'completed', 'a sourced fixed city permits weather briefing');
  assert.equal(contextReads, 2, 'even a permitted weather routine cannot read personal context');
  assert.ok(weatherPrompts.at(-1)?.includes('Kayseri'));
  assert.ok(weatherPrompts.at(-1)?.includes('https://example.org/weather'));
  weatherAvailable = false;
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /doğrulanamadı/);
  assert.equal(contextReads, 2);
  city = '';
  actions = [{ type: 'research', query: 'test' }];
  const researchLogs = await runRoutineNow('r1');
  assert.equal(outcome.status, 'partial', 'starting asynchronous research is not verified completion');
  assert.match(outcome.error, /research-1/);
  assert.match(researchLogs[0], /^pending research/);

  actions = [{ type: 'speak', content: 'deneme' }];
  delivery = 'headphone_voice'; privateOutput = false; statusAt = Date.now();
  const beforeSpeech = speechCalls; const beforeNotifications = notifications;
  const fallback = await runRoutineNow('r1');
  assert.equal(outcome.status, 'completed', 'notification is the defined headphone fallback');
  assert.equal(speechCalls, beforeSpeech, 'generic Bluetooth/speaker cannot receive routine speech');
  assert.equal(notifications, beforeNotifications + 1);
  assert.match(fallback[0], /notify fallback/);
  privateOutput = undefined;
  await runRoutineNow('r1');
  assert.equal(speechCalls, beforeSpeech, 'unknown native output never falls back to speaker');
  privateOutput = true; statusAt = Date.now() - 100_000;
  await runRoutineNow('r1');
  assert.equal(speechCalls, beforeSpeech, 'stale private heartbeat never enables speaker');
  statusAt = Date.now();
  await runRoutineNow('r1');
  assert.equal(speechCalls, beforeSpeech + 1, 'fresh explicit private output permits TTS');
  assert.equal(outcome.status, 'completed');
  ttsEnabled = false;
  await runRoutineNow('r1');
  assert.equal(speechCalls, beforeSpeech + 1, 'disabled TTS falls back even on a verified headphone');
  assert.equal(outcome.status, 'completed');
  ttsEnabled = true; speechResult = false;
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'partial', 'failed speech plus successful fallback is visible');
  speechThrows = true;
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'partial', 'a thrown speech error also uses notification fallback');
  speechThrows = false;
  privateOutput = false; permission = 'denied';
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.match(outcome.error, /izni/iu);
  permission = 'granted'; notificationId = '';
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed', 'an empty OS notification ID is not a successful fallback');
  notificationId = 'notification-id'; speechResult = true;
  actions = [{ type: 'summary', content: 'Genel özet', includePersonalContext: true }];
  const summaryBefore = speechCalls;
  await runRoutineNow('r1');
  assert.equal(speechCalls, summaryBefore, 'summary also falls back without private output');
  assert.equal(outcome.status, 'completed');
  console.log('✓ routine execution reports disabled/failed speech, unsupported actions and private-output notification fallback honestly');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
