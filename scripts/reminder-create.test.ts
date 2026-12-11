import { persistThenScheduleReminder } from '../lib/reminder-create';

const reminder = { id: 'r-1', text: 'ilaç al', dueAt: 100, done: false, createdAt: 1, notificationId: undefined as string | undefined };
const events: string[] = [];
let failures = 0;
function check(ok: boolean, label: string) {
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok) failures++;
}

async function main() {
  events.length = 0;
  const success = await persistThenScheduleReminder(reminder, {
    save: async (item) => { events.push(`save:${item.notificationId ?? 'none'}`); },
    schedule: async () => { events.push('schedule'); return { notificationId: 'n-1', silent: false }; },
    cancel: async (id) => { events.push(`cancel:${id}`); },
  });
  check(events.join(',') === 'save:none,schedule,save:n-1', 'durable row is written before scheduling and notification ID is persisted');
  check(success.notificationScheduled && success.reminder.notificationId === 'n-1', 'successful notification is returned as scheduled');

  events.length = 0;
  const localOnly = await persistThenScheduleReminder(reminder, {
    save: async () => { events.push('save'); },
    schedule: async () => { events.push('schedule'); return { silent: true, reason: 'permission' }; },
    cancel: async () => { events.push('cancel'); },
  });
  check(events.join(',') === 'save,schedule', 'permission denial still leaves a persisted local reminder');
  check(!localOnly.notificationScheduled, 'permission denial is not falsely reported as a scheduled notification');

  events.length = 0;
  let rejected = false;
  try {
    await persistThenScheduleReminder(reminder, {
      save: async () => { events.push('save-failed'); throw new Error('disk full'); },
      schedule: async () => { events.push('schedule-should-not-run'); return { silent: false }; },
      cancel: async () => { events.push('cancel'); },
    });
  } catch { rejected = true; }
  check(rejected && events.join(',') === 'save-failed', 'storage failure stops before scheduling and is surfaced');

  events.length = 0;
  rejected = false;
  try {
    await persistThenScheduleReminder(reminder, {
      save: async (item) => {
        events.push(`save:${item.notificationId ?? 'none'}`);
        if (item.notificationId) throw new Error('could not persist notification id');
      },
      schedule: async () => { events.push('schedule'); return { notificationId: 'orphan', silent: false }; },
      cancel: async (id) => { events.push(`cancel:${id}`); },
    });
  } catch { rejected = true; }
  check(rejected && events.join(',') === 'save:none,schedule,save:orphan,cancel:orphan', 'failed ID persistence cancels the orphaned system notification');

  console.log(`\n4 checks, ${failures} failed`);
  if (failures) process.exit(1);
}

main().catch((error) => { console.error(error); process.exit(1); });
