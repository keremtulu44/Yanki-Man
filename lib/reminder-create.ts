export type ReminderScheduleResult = {
  notificationId?: string;
  silent: boolean;
  reason?: 'permission' | 'schedule-failed';
};

/**
 * Save before scheduling so a notification can never exist without a durable
 * reminder row. If recording its notification ID fails, cancel the orphaned OS
 * notification and propagate the persistence error to the UI.
 */
export async function persistThenScheduleReminder<T extends { notificationId?: string }>(
  reminder: T,
  deps: {
    save: (item: T) => Promise<void>;
    schedule: (item: T) => Promise<ReminderScheduleResult>;
    cancel: (notificationId: string) => Promise<void>;
  },
): Promise<{ reminder: T; notificationScheduled: boolean; scheduleResult: ReminderScheduleResult }> {
  await deps.save(reminder);
  const scheduleResult = await deps.schedule(reminder);
  if (scheduleResult.notificationId) {
    const withNotificationId = { ...reminder, notificationId: scheduleResult.notificationId };
    try {
      await deps.save(withNotificationId);
      return { reminder: withNotificationId, notificationScheduled: true, scheduleResult };
    } catch (error) {
      await deps.cancel(scheduleResult.notificationId);
      throw error;
    }
  }
  return { reminder, notificationScheduled: false, scheduleResult };
}
