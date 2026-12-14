import assert from 'node:assert/strict';
function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}
async function main() {
  let calls: any[] = [];
  let writes = 0;
  let notifications = 0;
  let mode = 'fail';
  mock('../lib/storage', {
    getDriver: async () => null,
    getWatchlist: async () => [],
    saveWatchItem: async () => { writes++; },
    saveObservationLog: async () => { writes++; },
    updateWatchAfterCheck: async () => { writes++; },
  });
  mock('../lib/apiwrapper', { chatWithYanki: async (messages: any[], opts: any) => {
    calls.push({ messages, opts });
    if (mode === 'fail') throw new Error('web kullanılamıyor');
    if (mode === 'empty-web' && opts.model === 'web') return '  ';
    if (mode === 'refusal' && opts.model === 'web') return 'Güncel veriye erişimim yok.';
    if (mode === 'no-source' && opts.model === 'web') return 'Genel bir araştırma özeti.';
    if (mode === 'empty-deep' && opts.model === 'deep') return '  ';
    if (opts.model === 'web') return 'Bulgu: deneme https://example.org/kaynak';
    return 'Bağlantılar bağımsız doğrulanmadı.';
  } });
  mock('expo-notifications', { scheduleNotificationAsync: async () => { notifications++; } });
  mock('../lib/tts', { speak: async () => {} });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: false }) });
  mock('../lib/telegram', { isTelegramConfigured: async () => false });
  const observer = require('../lib/observer') as typeof import('../lib/observer');
  const item: any = { id:'1', query:'dolar', source:'web', lastValue:'eski değer', intervalMinutes:60 };
  await assert.rejects(observer.checkWatchItem(item), /web kullanılamıyor/);
  assert.equal(writes, 0, 'failure must preserve observation and last value');
  assert.equal(notifications, 0, 'failure must not be an alert');
  mode = 'refusal';
  await assert.rejects(observer.checkWatchItem(item), /canlı kaynak doğrulayamadı/);
  assert.equal(writes, 0, 'web refusal must not update observer data');
  assert.equal(notifications, 0);
  mode = 'fail';
  await assert.rejects(observer.createWatchItem('mesaj', 'telegram'), /destekleniyor/);
  await assert.rejects(observer.checkWatchItem({...item, source:'notification'}), /desteklenmiyor/);
  assert.equal(calls.length, 2, 'unsupported source must not add a web request');
  const research = require('../lib/research') as typeof import('../lib/research');
  const awaitCompletion = () => new Promise<any>((resolve) => {
    let unsub = () => {};
    unsub = research.subscribeResearch((jobs) => {
      const job = jobs[0];
      if (job && (job.status === 'done' || job.status === 'error')) { resolve(job); queueMicrotask(() => unsub()); }
    });
  });
  calls = [];
  const failed = awaitCompletion();
  await research.createResearchJob('örnek');
  const failedJob = await failed;
  assert.equal(failedJob.status, 'error');
  assert.match(failedJob.result, /sentez tamamlanmadı/);
  assert.deepEqual(calls.map(c=>c.opts.model), ['web']);
  research.clearResearchJobs(); mode = 'success'; calls = [];
  const success = awaitCompletion();
  await research.createResearchJob('örnek');
  const completed = await success;
  assert.equal(completed.status, 'done');
  assert.deepEqual(calls.map(c=>c.opts.model), ['web','deep']);
  assert.match(calls[1].messages[1].content, /doğrulanmadığını/);
  research.clearResearchJobs(); mode = 'empty-web'; calls = [];
  const emptyWeb = awaitCompletion();
  await research.createResearchJob('örnek');
  assert.equal((await emptyWeb).status, 'error', 'empty web output cannot complete research');
  assert.deepEqual(calls.map(c => c.opts.model), ['web']);
  research.clearResearchJobs(); mode = 'refusal'; calls = [];
  const refusal = awaitCompletion();
  await research.createResearchJob('örnek');
  assert.equal((await refusal).status, 'error', 'refusal is not a successful search');
  assert.deepEqual(calls.map(c => c.opts.model), ['web']);
  research.clearResearchJobs(); mode = 'no-source'; calls = [];
  const noSource = awaitCompletion();
  await research.createResearchJob('örnek');
  assert.equal((await noSource).status, 'error', 'persistent research requires source links');
  assert.deepEqual(calls.map(c => c.opts.model), ['web']);
  research.clearResearchJobs(); mode = 'empty-deep'; calls = [];
  const emptyDeep = awaitCompletion();
  await research.createResearchJob('örnek');
  assert.equal((await emptyDeep).status, 'error', 'empty synthesis cannot complete research');
  assert.deepEqual(calls.map(c => c.opts.model), ['web', 'deep']);
  console.log('✓ Araştırma ve gözlemci: hata, desteklenmeyen kaynak ve kaynak dürüstlüğü');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
