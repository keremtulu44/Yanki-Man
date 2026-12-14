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

/** Apply a native snooze without sacrificing the notification fallback.
 * Retrying the same action after a crash must not schedule a second alarm.
 */
export async function applyReminderSnooze(
  reminder: Reminder,
  dueAt: number,
  deps: {
    save: (reminder: Reminder) => Promise<void>;
    schedule: (reminder: Reminder) => Promise<{ notificationId?: string; silent: boolean; reason?: string }>;
    cancelNotification: (id: string) => Promise<void>;
  },
): Promise<void> {
  if (reminder.done || !Number.isFinite(dueAt) || dueAt <= Date.now()) throw new Error('Geçersiz veya süresi geçmiş erteleme.');
  if (reminder.dueAt === dueAt && reminder.notificationId) return;
  const previousNotification = reminder.notificationId;
  const updated = { ...reminder, dueAt, notificationId: undefined };
  await deps.save(updated);
  const scheduled = await deps.schedule(updated);
  if (!scheduled.notificationId) {
    throw new Error('Erteleme kaydedildi ancak bildirim planlanamadı; yeniden denenecek.');
  }
  try {
    await deps.save({ ...updated, notificationId: scheduled.notificationId });
  } catch (error) {
    await deps.cancelNotification(scheduled.notificationId);
    throw error;
  }
  if (previousNotification && previousNotification !== scheduled.notificationId) {
    await deps.cancelNotification(previousNotification);
  }
}
