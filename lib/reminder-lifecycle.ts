/**
 * Reminder DB/notification ordering kept separate from Expo APIs so the
 * completion path can be tested as a pure orchestration unit.
 */
import type { Reminder } from './types';

export interface ReminderCompletionDependencies {
  getReminders: () => Promise<Reminder[]>;
  updateDone: (id: string, done: boolean) => Promise<void>;
  cancelNotification: (notificationId: string) => Promise<void>;
}

/**
 * Capture the scheduled notification id before marking a reminder complete.
 * Once `done` is persisted, pending-only queries no longer return that row.
 */
export async function updateReminderCompletion(
  id: string,
  done: boolean,
  deps: ReminderCompletionDependencies
): Promise<void> {
  const before = done ? (await deps.getReminders()).find((reminder) => reminder.id === id) : undefined;
  await deps.updateDone(id, done);
  if (done && before?.notificationId) {
    await deps.cancelNotification(before.notificationId);
  }
}
