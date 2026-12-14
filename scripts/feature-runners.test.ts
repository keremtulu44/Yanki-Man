import assert from 'node:assert/strict';
import type { ObserverCreateParams, ReminderCreateParams, RoutineCreateParams } from '../lib/feature-capabilities';
import type { Reminder, Routine, WatchItem } from '../lib/types';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

async function main() {
  const reminders = new Map<string, Reminder>();
  const watches = new Map<string, WatchItem>();
  const routines = new Map<string, Routine>();
  let reminderCalls = 0;
  let observerCalls = 0;
  let routineSaves = 0;
  let lastResearchId: string | undefined;
  const delay = () => new Promise((resolve) => setTimeout(resolve, 10));
  mock('../lib/storage', {
    getReminders: async () => [...reminders.values()],
    getWatchlist: async () => [...watches.values()],
    getRoutines: async () => [...routines.values()],
    saveRoutine: async (routine: Routine, strict: boolean) => { assert.equal(strict, true); routineSaves++; routines.set(routine.id, routine); },
  });
  mock('../lib/reminders', { createReminder: async (text: string, dueAt: number, options: { id: string; timezone: string; deliveryMode: 'notification' | 'headphone_voice' }) => {
    reminderCalls++;
    await delay();
    if (reminders.has(options.id)) return { ...reminders.get(options.id)!, notificationScheduled: true };
    const reminder: Reminder = { id: options.id, text, dueAt, timezone: options.timezone, deliveryMode: options.deliveryMode, done: false, createdAt: 1, notificationId: 'notification' };
    reminders.set(options.id, reminder);
    return { ...reminder, notificationScheduled: true };
  } });
  mock('../lib/observer', { createWatchItem: async (query: string, source: 'web', intervalMinutes: number, threshold: any, id: string) => {
    observerCalls++;
    await delay();
    if (watches.has(id)) return watches.get(id)!;
    const item: WatchItem = { id, query, source, intervalMinutes, threshold, enabled: true, lastCheck: null, lastValue: null, lastChange: null, alertThreshold: '2%', createdAt: 1, checkCount: 0, changeCount: 0 };
    watches.set(id, item);
    return item;
  } });
  mock('../lib/research', { createResearchJob: async (query: string, id: string) => { lastResearchId = id; return { id, persistentId: id, query, status: 'searching' }; } });
  mock('../lib/settings', { loadPrefs: async () => ({ tts: true, handsFreeReminderReplies: false }) });
  const { appFeatureRunners } = require('../lib/feature-runners') as typeof import('../lib/feature-runners');
  const a = appFeatureRunners();
  const b = appFeatureRunners();
  const reminderParams: ReminderCreateParams = { text: 'su', dueAt: Date.now() + 60_000, timezone: 'Europe/Istanbul', deliveryMode: 'notification' };
  const r1 = a.reminder!(reminderParams, 'turn');
  const r2 = b.reminder!({ ...reminderParams }, 'turn');
  assert.strictEqual(r1, r2, 'concurrent identical feature calls share a promise across adapter instances');
  await assert.rejects(b.reminder!({ ...reminderParams, text: 'ilaç' }, 'turn'), /farklı/);
  assert.equal((await r1).reminder.id, 'feature-reminder-turn');
  assert.equal(reminderCalls, 1);
  assert.equal((await b.reminder!(reminderParams, 'turn')).reminder.id, 'feature-reminder-turn', 'completed retry reuses durable ID');
  assert.equal(reminders.size, 1);

  const observerParams: ObserverCreateParams = { query: 'Dolar', source: 'web', intervalMinutes: 30, threshold: { value: 2, unit: '%', direction: 'both' } };
  const o1 = a.observer!(observerParams, 'turn');
  const o2 = b.observer!(observerParams, 'turn');
  assert.strictEqual(o1, o2);
  await assert.rejects(b.observer!({ ...observerParams, intervalMinutes: 60 }, 'turn'), /farklı/);
  assert.equal((await o1).id, 'feature-observer-turn');
  assert.equal(observerCalls, 1);
  assert.equal((await b.observer!(observerParams, 'turn')).id, 'feature-observer-turn');
  assert.equal(watches.size, 1);

  const routineParams: RoutineCreateParams = { name: 'Su', trigger: { type: 'time', time: '08:00' }, delivery: 'notification', content: 'Su iç', action: 'notify' };
  const t1 = a.routine!(routineParams, 'turn');
  const t2 = b.routine!(routineParams, 'turn');
  assert.strictEqual(t1, t2);
  await assert.rejects(b.routine!({ ...routineParams, content: 'ilaç' }, 'turn'), /farklı/);
  assert.equal((await t1).id, 'feature-routine-turn');
  assert.equal(routineSaves, 1);
  assert.equal((await b.routine!(routineParams, 'turn')).id, 'feature-routine-turn');
  assert.equal(routineSaves, 1, 'completed routine retry does not rewrite durable row');
  await assert.rejects(b.routine!({ ...routineParams, content: 'ilaç' }, 'turn'), /farklı/);

  const research = await a.research!({ query: 'güneş' }, 'turn');
  assert.equal(lastResearchId, 'feature-research-turn');
  assert.equal(research.persistentId, 'feature-research-turn');
  console.log('✓ real feature adapters forward stable IDs, verify storage and suppress concurrent duplicate operations');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
