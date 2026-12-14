/**
 * Pure reminder lifecycle unit tests. These verify call ordering only; they do
 * not exercise Expo notifications or Android delivery.
 */
import { applyReminderSnooze, updateReminderCompletion } from '../lib/reminder-lifecycle';
import { nativeReminderAckIds, nativeReminderQueue, parseNativeReminderActions, pendingNativeReminderActions } from '../lib/reminder-native-queue';
import type { Reminder } from '../lib/types';

let passed = 0;
let failed = 0;
function eq(actual: unknown, expected: unknown, label: string) {
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? '✓' : '✗'} ${label}${ok ? '' : ` — expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`}`);
}

async function main() {
  console.log('[reminder completion ordering]');
  const events: string[] = [];
  const reminders: Reminder[] = [
    { id: 'r-1', text: 'test', dueAt: 10, done: false, createdAt: 1, notificationId: 'n-1' },
  ];
  await updateReminderCompletion('r-1', true, {
    getReminders: async () => { events.push('read'); return reminders; },
    updateDone: async (id, done) => { events.push(`update:${id}:${done}`); },
    cancelNotification: async (id) => { events.push(`cancel:${id}`); },
  });
  eq(events, ['read', 'update:r-1:true', 'cancel:n-1'], 'notification id captured before done row leaves pending set');

  events.length = 0;
  await updateReminderCompletion('r-1', false, {
    getReminders: async () => { events.push('read'); return reminders; },
    updateDone: async (id, done) => { events.push(`update:${id}:${done}`); },
    cancelNotification: async (id) => { events.push(`cancel:${id}`); },
  });
  eq(events, ['update:r-1:false'], 'un-completing does not cancel a scheduled notification');

  events.length = 0;
  await updateReminderCompletion('missing', true, {
    getReminders: async () => { events.push('read'); return reminders; },
    updateDone: async (id, done) => { events.push(`update:${id}:${done}`); },
    cancelNotification: async (id) => { events.push(`cancel:${id}`); },
  });
  eq(events, ['read', 'update:missing:true'], 'missing reminder does not cancel another notification');

  console.log('[native snooze fallback]');
  const future = Date.now() + 600_000;
  let row: Reminder = { ...reminders[0] };
  let failSchedule = false;
  let failIdSave = false;
  const deps = {
    save: async (value: Reminder) => {
      events.push(`save:${value.notificationId ?? 'none'}`);
      if (failIdSave && value.notificationId === 'new-id') throw new Error('disk full');
      row = { ...value };
    },
    schedule: async () => { events.push('schedule'); return failSchedule ? { silent: true, reason: 'permission' } : { silent: false, notificationId: 'new-id' }; },
    cancelNotification: async (id: string) => { events.push(`cancel:${id}`); },
  };
  events.length = 0;
  await applyReminderSnooze(row, future, deps);
  eq(events, ['save:none', 'schedule', 'save:new-id', 'cancel:n-1'], 'new alarm is persisted before the previous alarm is canceled');
  eq(row.notificationId, 'new-id', 'new notification ID is stored');
  events.length = 0;
  await applyReminderSnooze(row, future, deps);
  eq(events, [], 'replayed snooze does not duplicate an already scheduled alarm');
  row = { ...reminders[0] }; events.length = 0; failSchedule = true;
  try { await applyReminderSnooze(row, future, deps); } catch { events.push('error'); }
  eq(events, ['save:none', 'schedule', 'error'], 'failed scheduling leaves persisted snooze and propagates failure for retry');
  failSchedule = false; events.length = 0;
  await applyReminderSnooze(row, future, deps);
  eq(events, ['save:none', 'schedule', 'save:new-id'], 'retry schedules a missing fallback');
  row = { ...reminders[0] }; failIdSave = true; events.length = 0;
  try { await applyReminderSnooze(row, future, deps); } catch { events.push('error'); }
  eq(events, ['save:none', 'schedule', 'save:new-id', 'cancel:new-id', 'error'], 'ID persistence failure cancels orphaned new alarm');

  console.log('[native action reconciliation]');
  const actionRows = parseNativeReminderActions([
    { id: 'a', reminderId: 'r-1', action: 'snooze', dueAt: 2000 },
    { id: 'b', reminderId: 'r-2', action: 'done' },
    { id: 'c', reminderId: 'r-1', action: 'snooze', dueAt: 'bad' },
    { id: 'd', reminderId: 'r-1', action: 'other' },
  ]);
  eq(actionRows.map((a) => a.id), ['a', 'b'], 'invalid native snooze and action are ignored');
  eq(pendingNativeReminderActions(actionRows, ['a']).map((a) => a.id), ['b'], 'acknowledged action is not replayed');
  eq(nativeReminderAckIds(['a'], actionRows), ['a', 'b'], 'ack IDs are unique');
  const queueRows: Reminder[] = [
    { id: 'r-1', text: 'water', dueAt: 1000, done: false, createdAt: 1 },
    { id: 'r-2', text: 'done', dueAt: 1000, done: false, createdAt: 1 },
    { id: 'r-3', text: 'notify', dueAt: 1000, done: false, createdAt: 1, deliveryMode: 'notification' },
  ];
  eq(nativeReminderQueue(queueRows, actionRows), [{ id: 'r-1', text: 'water', dueAt: 2000, done: false }], 'queue preserves native snooze and suppresses done and notification-only reminders');
  eq(nativeReminderQueue([{ ...queueRows[0], dueAt: 2000, notificationId: 'new-notification' }], actionRows), [{ id: 'r-1', text: 'water', dueAt: 2000, done: false, notificationId: 'new-notification' }], 'new native notification ID is retained after durable snooze');
  eq(nativeReminderQueue([{ ...queueRows[0], notificationId: 'old-notification' }], actionRows), [{ id: 'r-1', text: 'water', dueAt: 2000, done: false }], 'old notification ID is not reused for an unacknowledged snooze');

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error('Reminder lifecycle test crashed:', error);
  process.exit(1);
});
