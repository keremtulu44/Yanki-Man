import assert from 'node:assert/strict';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  let currentItem: any = {
    id: 'watch-threshold-1', query: 'Dolar kuru', source: 'web', intervalMinutes: 30,
    lastCheck: null, lastValue: null, lastChange: null, enabled: true,
    alertThreshold: '2%', createdAt: 1, checkCount: 0, changeCount: 0,
    threshold: { value: 2, unit: '%', direction: 'both', baselineValue: null, baselineUnit: null, lastNotifiedValue: null, lastSpokenValue: null, lastSpokenAt: null },
  };
  const logs: any[] = [];
  const measurements = [100, 101, 102.1, 102.1, 102.1, 99.9, 99.9];
  let notifications = 0;
  let notificationFails = false;
  let emptyNotificationId = false;
  let deliveryAvailable = false;
  let deliveryResult = false;
  let deliveryCalls = 0;
  let updates = 0;
  let lastContext: any;
  let lastSpokenText = '';
  let alertAi = true;
  mock('../lib/storage', {
    saveObservationLog: async (log: any, strict: boolean) => { assert.equal(strict, Boolean(currentItem.threshold)); logs.push(log); },
    updateWatchAfterCheck: async () => {},
    updateWatchThresholdMeasurement: async (_id: string, display: string, changed: boolean, baseline: number, unit: string, lastNotified: number | null, strict: boolean, spoken?: { value: number; at: number }) => {
      assert.equal(strict, true);
      currentItem = { ...currentItem, lastValue: display, threshold: { ...currentItem.threshold, baselineValue: baseline, baselineUnit: unit, lastNotifiedValue: lastNotified, lastSpokenValue: spoken?.value ?? currentItem.threshold.lastSpokenValue ?? null, lastSpokenAt: spoken?.at ?? currentItem.threshold.lastSpokenAt ?? null } };
      updates++;
    },
    getWatchItem: async () => currentItem, getWatchlist: async () => [],
    saveWatchItem: async (_item: unknown, strict: boolean) => { assert.equal(strict, true); },
  });
  mock('../lib/apiwrapper', { chatWithYanki: async (_messages: unknown, options: { tag: string }) => {
    if (options.tag === 'observer-alert') { if (!alertAi) throw new Error('offline'); return 'Kur 102,1 TRY oldu; kaynak bağımsız doğrulanmadı.'; }
    if (options.tag === 'observer-check') return 'Yeni metin değeri';
    const value = measurements.shift();
    if (value === undefined) return 'not json';
    return JSON.stringify({ value, unit: 'TRY', timestamp: '2026-12-13T10:00:00Z', sourceUrl: 'https://example.org/rate', summary: 'Kaynakta yayımlanan kur' });
  } });
  mock('expo-notifications', { scheduleNotificationAsync: async () => { if (notificationFails) throw new Error('notification denied'); if (emptyNotificationId) return ''; notifications++; return 'notification-id'; } });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: false }) });
  mock('../lib/telegram', { isTelegramConfigured: async () => false, sendTelegramMessage: async () => {} });
  mock('../lib/tts', { speak: async () => { throw new Error('observer must use registered delivery'); } });

  const observer = require('../lib/observer') as typeof import('../lib/observer');
  observer.setObserverDelivery({ available: async () => deliveryAvailable, deliver: async (text, context) => { deliveryCalls++; lastSpokenText = text; lastContext = context; return deliveryResult; } });
  const first = await observer.checkWatchItem(currentItem);
  assert.equal(first.changed, false);
  assert.equal(currentItem.threshold.baselineValue, 100);
  assert.equal(currentItem.threshold.lastNotifiedValue, null);
  assert.equal(first.sourceUrl, 'https://example.org/rate');
  assert.equal(first.measurementAt, Date.parse('2026-12-13T10:00:00Z'));
  assert.equal(first.numericValue, 100);
  assert.equal(first.measurementUnit, 'TRY');
  assert.match(first.newValue, /bağımsız doğrulanmadı/);
  assert.equal(notifications, 0);
  const below = await observer.checkWatchItem(currentItem);
  assert.equal(below.changed, false);
  assert.equal(currentItem.threshold.baselineValue, 100);
  const rise = await observer.checkWatchItem(currentItem);
  assert.equal(rise.changed, true);
  assert.equal(currentItem.threshold.baselineValue, 100, 'notification scheduling never moves the spoken baseline');
  assert.equal(currentItem.threshold.lastNotifiedValue, 102.1);
  assert.equal(currentItem.threshold.lastSpokenValue, null);
  assert.equal(notifications, 1);
  assert.equal(deliveryCalls, 0, 'unavailable output never speaks');

  deliveryAvailable = true; deliveryResult = false;
  const retryFailed = await observer.checkWatchItem(currentItem);
  assert.equal(retryFailed.changed, false, 'system notification remains deduplicated');
  assert.equal(deliveryCalls, 1, 'same threshold crossing retries failed TTS separately');
  assert.equal(currentItem.threshold.lastSpokenValue, null);
  assert.equal(notifications, 1);
  deliveryResult = true;
  const retrySpoken = await observer.checkWatchItem(currentItem);
  assert.equal(retrySpoken.changed, false);
  assert.equal(deliveryCalls, 2);
  assert.equal(currentItem.threshold.lastSpokenValue, 102.1);
  assert.ok(currentItem.threshold.lastSpokenAt! > 0);
  assert.equal(lastContext.sourceUrl, 'https://example.org/rate');
  assert.equal(lastContext.measurementAt, first.measurementAt);
  assert.equal(lastSpokenText, 'Kur 102,1 TRY oldu; kaynak bağımsız doğrulanmadı.');
  assert.equal(notifications, 1);

  const fall = await observer.checkWatchItem(currentItem);
  assert.equal(fall.changed, true, 'decrease from last actually spoken value alerts');
  assert.equal(currentItem.threshold.lastSpokenValue, 99.9);
  assert.equal(currentItem.threshold.lastNotifiedValue, 99.9);
  assert.equal(notifications, 2);
  const same = await observer.checkWatchItem(currentItem);
  assert.equal(same.changed, false);
  assert.equal(deliveryCalls, 3, 'same value after completed speech does not retry');
  assert.equal(notifications, 2);
  const logsBefore = logs.length; const updatesBefore = updates;
  await assert.rejects(observer.checkWatchItem(currentItem), /doğrulanabilir JSON/);
  assert.equal(logs.length, logsBefore);
  assert.equal(updates, updatesBefore);

  measurements.push(105, 105, 105, 110);
  deliveryAvailable = false; notificationFails = true;
  await assert.rejects(observer.checkWatchItem(currentItem), /bildirimi planlanamadı/);
  assert.equal(currentItem.threshold.lastSpokenValue, 99.9);
  assert.equal(currentItem.threshold.lastNotifiedValue, 99.9);
  notificationFails = false; emptyNotificationId = true;
  await assert.rejects(observer.checkWatchItem(currentItem), /bildirimi planlanamadı/);
  assert.equal(currentItem.threshold.lastNotifiedValue, 99.9, 'empty OS notification ID is not success');
  emptyNotificationId = false;
  const retry = await observer.checkWatchItem(currentItem);
  assert.equal(retry.changed, true);
  assert.equal(currentItem.threshold.lastNotifiedValue, 105);
  assert.equal(currentItem.threshold.lastSpokenValue, 99.9);
  assert.equal(notifications, 3);
  deliveryAvailable = true; deliveryResult = true; notificationFails = true; alertAi = false;
  const spokenFallback = await observer.checkWatchItem(currentItem);
  assert.equal(spokenFallback.changed, true);
  assert.equal(currentItem.threshold.lastSpokenValue, 110, 'completed speech suppresses a failed notification scheduling attempt');
  assert.match(lastSpokenText, /Dolar kuru/);
  assert.equal(notifications, 3);

  await assert.rejects(observer.createWatchItem('Dolar', 'web', 15), /en az 30 dakika/);
  currentItem = { ...currentItem, threshold: undefined };
  notificationFails = false; deliveryAvailable = false;
  const legacy = await observer.checkWatchItem(currentItem);
  assert.equal(legacy.changed, true, 'legacy text watch retains its comparison path');
  console.log('✓ observer threshold: spoken baseline, notification/TTS retry separation, source metadata, strict storage and legacy fallback');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
