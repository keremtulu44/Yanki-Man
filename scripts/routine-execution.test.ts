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
  mock('../lib/research', { createResearchJob: async () => {} });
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
  console.log('✓ routine execution reports disabled/failed speech and unsupported actions honestly');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
