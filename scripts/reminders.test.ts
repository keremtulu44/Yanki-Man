/**
 * Pure reminder lifecycle unit tests. These verify call ordering only; they do
 * not exercise Expo notifications or Android delivery.
 */
import { updateReminderCompletion } from '../lib/reminder-lifecycle';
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

  console.log(`\n${passed} passed, ${failed} failed`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error('Reminder lifecycle test crashed:', error);
  process.exit(1);
});
