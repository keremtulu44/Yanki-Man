import assert from 'node:assert/strict';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  let actions: any[] = [];
  let ttsEnabled = false;
  let speechResult = false;
  let outcome: any;
  let contextReads = 0;
  mock('../lib/storage', {
    getRoutine: async () => ({ id: 'r1', name: 'Test', description: 'Deneme', actions }),
    getChatHistory: async () => { contextReads++; return []; },
    getMemories: async () => { contextReads++; return []; },
    updateRoutineAfterRun: async (_id: string, result: unknown, strict: boolean) => { assert.equal(strict, true); outcome = result; },
  });
  mock('../lib/apiwrapper', { chatWithYanki: async () => 'özet' });
  mock('expo-notifications', { scheduleNotificationAsync: async () => 'notification-id' });
  mock('../lib/tts', { speak: async () => speechResult });
  mock('../lib/research', { createResearchJob: async () => ({ id: 'research-1' }) });
  mock('../lib/telegram', { sendTelegramMessage: async () => {} });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: ttsEnabled }) });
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
  actions = [{ type: 'summary', content: 'Sohbet özeti', includePersonalContext: true }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'completed');
  assert.equal(contextReads, 2, 'explicit personal-context consent permits the requested summary');
  actions = [{ type: 'summary', content: 'Hava durumu', includePersonalContext: true }];
  await runRoutineNow('r1');
  assert.equal(outcome.status, 'failed');
  assert.equal(contextReads, 2, 'weather guard applies even with personal-context consent');
  actions = [{ type: 'research', query: 'test' }];
  const researchLogs = await runRoutineNow('r1');
  assert.equal(outcome.status, 'partial', 'starting asynchronous research is not verified completion');
  assert.match(outcome.error, /research-1/);
  assert.match(researchLogs[0], /^pending research/);
  console.log('✓ routine execution reports disabled/failed speech and unsupported actions honestly');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
