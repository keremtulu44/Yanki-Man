import assert from 'node:assert/strict';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  const item: any = {
    id: 'watch-threshold-1', query: 'Dolar kuru', source: 'web', intervalMinutes: 30,
    lastCheck: null, lastValue: null, lastChange: null, enabled: true,
    alertThreshold: '2%', createdAt: 1, checkCount: 0, changeCount: 0,
    threshold: { value: 2, unit: '%', direction: 'both', baselineValue: null, baselineUnit: null, lastNotifiedValue: null },
  };
  const logs: any[] = [];
  const measurements = [100, 101, 102.1, 99.9];
  let notifications = 0;
  let notificationFails = false;
  let spoken = 0;
  let updates = 0;
  let currentItem = item;
  mock('../lib/storage', {
    saveObservationLog: async (log: any, strict: boolean) => { assert.equal(strict, Boolean(currentItem.threshold)); logs.push(log); },
    updateWatchAfterCheck: async () => {},
    updateWatchThresholdMeasurement: async (_id: string, display: string, changed: boolean, baseline: number, unit: string, lastNotified: number | null, strict: boolean) => {
      assert.equal(strict, true);
      currentItem = {
        ...currentItem,
        lastValue: display,
        threshold: { ...currentItem.threshold, baselineValue: baseline, baselineUnit: unit, lastNotifiedValue: lastNotified },
      };
      updates++;
    },
    getWatchItem: async () => currentItem,
    getWatchlist: async () => [],
    saveWatchItem: async (_item: unknown, strict: boolean) => { assert.equal(strict, true); },
  });
  mock('../lib/apiwrapper', { chatWithYanki: async () => {
    const value = measurements.shift();
    if (value === undefined) return 'not json';
    return JSON.stringify({
      value, unit: 'TRY', timestamp: '2026-12-13T10:00:00Z',
      sourceUrl: 'https://example.org/rate', summary: 'Kaynakta yayımlanan kur',
    });
  } });
  mock('expo-notifications', { scheduleNotificationAsync: async () => { if (notificationFails) throw new Error("notification denied"); notifications++; } });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: false }) });
  mock('../lib/telegram', { isTelegramConfigured: async () => false, sendTelegramMessage: async () => {} });
  mock('../lib/tts', { speak: async () => { spoken++; return true; } });

  const observer = require('../lib/observer') as typeof import('../lib/observer');
  const first = await observer.checkWatchItem(currentItem);
  assert.equal(first.changed, false, 'first valid measurement establishes baseline only');
  assert.equal(currentItem.threshold.baselineValue, 100);
  assert.equal(currentItem.threshold.lastNotifiedValue, null);
  assert.match(first.newValue, /https:\/\/example.org\/rate/);
  assert.match(first.newValue, /bağımsız doğrulanmadı/);
  assert.equal(notifications, 0);

  const below = await observer.checkWatchItem(currentItem);
  assert.equal(below.changed, false, 'below-threshold move does not alert');
  assert.equal(currentItem.threshold.baselineValue, 100, 'baseline stays at first measurement before alert');

  const rise = await observer.checkWatchItem(currentItem);
  assert.equal(rise.changed, true, 'two-way threshold alerts on increase');
  assert.equal(currentItem.threshold.baselineValue, 102.1);
  assert.equal(currentItem.threshold.lastNotifiedValue, 102.1);
  assert.equal(notifications, 1);

  const fall = await observer.checkWatchItem(currentItem);
  assert.equal(fall.changed, true, 'same threshold alerts on decrease from last notification');
  assert.equal(currentItem.threshold.lastNotifiedValue, 99.9);
  assert.equal(notifications, 2);
  assert.equal(spoken, 0, 'unverified output route must never speak alerts over a speaker');
  assert.equal(logs.length, 4);
  assert.equal(updates, 4);
  await assert.rejects(observer.checkWatchItem(currentItem), /doğrulanabilir JSON/);
  assert.equal(logs.length, 4, 'invalid sourced measurements are not persisted as observations');
  assert.equal(updates, 4, 'invalid sourced measurements do not move the baseline');
  assert.equal(notifications, 2, 'invalid sourced measurements do not create alerts');

  measurements.push(105, 105);
  notificationFails = true;
  await assert.rejects(observer.checkWatchItem(currentItem), /bildirimi planlanamadı/);
  assert.equal(currentItem.threshold.baselineValue, 99.9, 'failed scheduling retains baseline');
  assert.equal(currentItem.threshold.lastNotifiedValue, 99.9, 'failed scheduling does not claim a notification');
  notificationFails = false;
  const retry = await observer.checkWatchItem(currentItem);
  assert.equal(retry.changed, true, 'next check retries the same threshold change');
  assert.equal(currentItem.threshold.lastNotifiedValue, 105);
  assert.equal(notifications, 3);

  await assert.rejects(observer.createWatchItem('Dolar', 'web', 15), /en az 30 dakika/);
  currentItem = { ...currentItem, threshold: undefined };
  const legacyNoThreshold = await observer.checkWatchItem(currentItem);
  assert.equal(legacyNoThreshold.changed, true, 'legacy text watch remains on its existing comparison path');

  console.log('✓ observer numeric thresholds: baseline, both directions, duplicate suppression, source metadata, strict persistence and legacy fallback');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
