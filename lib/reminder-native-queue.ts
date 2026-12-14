import type { Reminder } from './types';

export interface NativeReminderAction { id: string; reminderId: string; action: 'done' | 'snooze'; dueAt?: number; at?: number; transcript?: string }

export function parseNativeReminderActions(value: unknown): NativeReminderAction[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || typeof item.reminderId !== 'string' || !item.reminderId) return [];
    if (item.action !== 'done' && item.action !== 'snooze') return [];
    if (item.action === 'snooze' && (typeof item.dueAt !== 'number' || !Number.isFinite(item.dueAt) || item.dueAt <= 0)) return [];
    return [{ id: item.id, reminderId: item.reminderId, action: item.action, ...(typeof item.dueAt === 'number' && Number.isFinite(item.dueAt) ? { dueAt: item.dueAt } : {}), ...(typeof item.at === 'number' && Number.isFinite(item.at) ? { at: item.at } : {}), ...(typeof item.transcript === 'string' ? { transcript: item.transcript.slice(0, 120) } : {}) }];
  });
}

export function pendingNativeReminderActions(actions: NativeReminderAction[], ack: string[]): NativeReminderAction[] {
  const known = new Set(ack);
  return actions.filter((action) => !known.has(action.id));
}

export function nativeReminderAckIds(ack: string[], applied: NativeReminderAction[]): string[] {
  return [...new Set([...ack, ...applied.map((action) => action.id)])].slice(-200);
}

/** Preserve native snoozes while JS reconciliation is pending; never replay a done item. */
export function nativeReminderQueue(reminders: Reminder[], actions: NativeReminderAction[]) {
  const done = new Set(actions.filter((action) => action.action === 'done').map((action) => action.reminderId));
  const snoozes = new Map<string, number>();
  for (const action of actions) {
    if (action.action === 'snooze' && action.dueAt) snoozes.set(action.reminderId, Math.max(snoozes.get(action.reminderId) ?? 0, action.dueAt));
  }
  return reminders.filter((reminder) => !reminder.done && !done.has(reminder.id) && (reminder.deliveryMode === undefined || reminder.deliveryMode === 'headphone_voice')).map((reminder) => ({
    id: reminder.id, text: reminder.text, dueAt: Math.max(reminder.dueAt, snoozes.get(reminder.id) ?? 0), done: false, ...(reminder.notificationId && (!snoozes.has(reminder.id) || reminder.dueAt >= (snoozes.get(reminder.id) ?? 0)) ? { notificationId: reminder.notificationId } : {}),
  }));
}
