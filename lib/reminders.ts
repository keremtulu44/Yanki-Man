import { isReminderCreateIntent } from './reminder-time';
/**
 * Yankı — Hatırlatıcılar
 *
 * Android gerçekleri (2026-12):
 *  • Bildirim izni yoksa hatırlatıcı kurulabilir ama GÖRÜNMEZ → kullanıcıya
 *    net söylenir, izin bir kez istenir, reddedilirse Ayarlar'a yönlendirme.
 *  • Android 14'te SCHEDULE_EXACT_ALARM yeni kurulumda kapalıdır. expo-
 *    notifications bu durumda alarmı INEXACT kurar → uygulama kapalıyken
 *    birkaç dakika gecikme olabilir. UI bunu "yaklaşık" diye işaretler.
 *  • Bildirim kanalları ilk oluşturmada kilitlenir; `lib/permissions` ile
 *    tek yerden hazırlanır.
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { DeliveryMode, Reminder } from './types';
import { saveReminder, deleteReminder, updateReminderDone, getPendingReminders, getOverdueReminders, getReminders } from './storage';
import { requestNotifications } from './permissions';
import { applyReminderSnooze, updateReminderCompletion } from './reminder-lifecycle';
import { persistThenScheduleReminder } from './reminder-create';
import { parseReminderTime } from './reminder-time';
import { nativeReminderAckIds, nativeReminderQueue, parseNativeReminderActions, pendingNativeReminderActions, type NativeReminderAction } from './reminder-native-queue';
export { parseReminderTime } from './reminder-time';

// Ön planda gelen bildirim: başlık + gövde görünsün (expo-notifications 0.28)
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

const NATIVE_REMINDERS_FILE = 'yanki-reminders-native.json';
const NATIVE_REMINDER_ACTIONS_FILE = 'yanki-reminder-actions.json';
const NATIVE_REMINDER_ACK_FILE = 'yanki-reminder-actions-ack.json';
let reminderReconciliation: Promise<void> = Promise.resolve();

function nativeReminderPath(file: string): string | null {
  const dir = (FileSystem as unknown as { documentDirectory?: string | null }).documentDirectory;
  return Platform.OS === 'android' && dir ? `${dir}${file}` : null;
}

async function readNativeReminderActions(): Promise<{ actions: NativeReminderAction[]; ack: string[] }> {
  const path = nativeReminderPath(NATIVE_REMINDER_ACTIONS_FILE);
  const ackPath = nativeReminderPath(NATIVE_REMINDER_ACK_FILE);
  if (!path || !ackPath) return { actions: [], ack: [] };
  const [actionInfo, ackInfo] = await Promise.all([FileSystem.getInfoAsync(path), FileSystem.getInfoAsync(ackPath)]);
  const [actionRaw, ackRaw] = await Promise.all([
    actionInfo.exists ? FileSystem.readAsStringAsync(path) : Promise.resolve(null),
    ackInfo.exists ? FileSystem.readAsStringAsync(ackPath) : Promise.resolve(null),
  ]);
  const parsed = actionRaw ? JSON.parse(actionRaw) : null;
  const ackParsed = ackRaw ? JSON.parse(ackRaw) : null;
  const ack = Array.isArray(ackParsed?.ids) ? ackParsed.ids.filter((id: unknown): id is string => typeof id === 'string' && id.length > 0) : [];
  return { actions: parseNativeReminderActions(parsed?.actions), ack };
}

/** JS→native queue. A native snooze/done remains effective while JS is still reconciling. */
export async function syncNativeReminderQueue(reminders: Reminder[], voiceEnabled: boolean): Promise<void> {
  const path = nativeReminderPath(NATIVE_REMINDERS_FILE);
  if (!path) return;
  const { actions, ack } = await readNativeReminderActions();
  await FileSystem.writeAsStringAsync(path, JSON.stringify({
    version: 1,
    updatedAt: Date.now(),
    voiceEnabled,
    reminders: nativeReminderQueue(reminders, pendingNativeReminderActions(actions, ack)),
  }));
}

/** Apply native hands-free replies once JS is foregrounded again. */
export function reconcileNativeReminderActions(): Promise<void> {
  const task = reminderReconciliation.catch(() => {}).then(reconcileNativeReminderActionsOnce);
  reminderReconciliation = task;
  return task;
}

async function reconcileNativeReminderActionsOnce(): Promise<void> {
  const ackPath = nativeReminderPath(NATIVE_REMINDER_ACK_FILE);
  if (!ackPath) return;
  try {
    const { actions, ack } = await readNativeReminderActions();
    const pending = pendingNativeReminderActions(actions, ack);
    if (!pending.length) return;
    for (const action of pending) {
      // Strict read ensures a transient DB failure does not discard the queue.
      const reminder = (await getReminders('all', true)).find((item) => item.id === action.reminderId);
      if (!reminder) continue;
      if (action.action === 'done') {
        if (!reminder.done) {
          await updateReminderDone(reminder.id, true);
          await cancelReminderNotification(reminder.notificationId);
        }
      } else if (action.action === 'snooze' && action.dueAt && !reminder.done && reminder.dueAt <= action.dueAt) {
        if (action.dueAt > Date.now()) {
          await applyReminderSnooze(reminder, action.dueAt, {
            save: saveReminder, schedule: scheduleReminderNotification, cancelNotification: cancelReminderNotification,
          });
        } else if (reminder.dueAt < action.dueAt) {
          // Preserve the native action even if the app reopened after its new due time.
          await saveReminder({ ...reminder, dueAt: action.dueAt, notificationId: undefined });
          await cancelReminderNotification(reminder.notificationId);
        }
      }
    }
    // The native writer appends to its own file. A separate acknowledgement
    // avoids deleting an action appended concurrently while JS is reconciling.
    await FileSystem.writeAsStringAsync(ackPath, JSON.stringify({ version: 1, ids: nativeReminderAckIds(ack, pending) }));
  } catch (error) {
    // Keep unacknowledged actions so a transient SQLite/file error can retry.
    console.warn('Yankı hatırlatıcı yanıtı uzlaştırılamadı', error);
  }
}

/** Geriye dönük API adı — `lib/permissions` üzerinden tek yol. */
export async function requestNotificationPermissions(): Promise<boolean> {
  if (!Device.isDevice) return true; // emülatör
  return requestNotifications();
}

/**
 * Bildirimler gerçekten gösterilebilir mi? (izin verilmiş mi)
 * Planlama öncesi bunu kontrol edip kullanıcıyı uyarıyoruz.
 */
export async function notificationsVisible(): Promise<boolean> {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === 'granted';
  } catch {
    return false;
  }
}

export function isReminderIntent(text: string): boolean {
  return isReminderCreateIntent(text);
}

export function formatDueAt(ts: number): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow = d.toDateString() === tomorrow.toDateString();

  const time = d.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  if (isToday) return `Bugün ${time}`;
  if (isTomorrow) return `Yarın ${time}`;
  return d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(ts: number): string {
  const diff = ts - Date.now();
  if (diff <= 0) return 'süresi geçti';
  const mins = Math.floor(diff / 60000);
  if (mins < 60) return `${mins} dk kaldı`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} sa kaldı`;
  const days = Math.floor(hrs / 24);
  return `${days} gün kaldı`;
}

// --- Bildirim planlama ---
export interface ScheduleResult {
  notificationId?: string;
  /** Bildirim izni yok ya da sistem planlaması başarısız oldu. */
  silent: boolean;
  reason?: 'permission' | 'schedule-failed';
}

export type CreatedReminder = Reminder & { notificationScheduled: boolean; notificationReason?: 'permission' | 'schedule-failed' }

export async function scheduleReminderNotification(reminder: Reminder): Promise<ScheduleResult> {
  try {
    const visible = await notificationsVisible();
    if (!visible) return { silent: true, reason: 'permission' };

    // Uygulama açıkken de gösterilsin diye kanal bilgisi verilir (Android 8+).
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: '🔔 Yankı hatırlatıyor',
        body: reminder.text,
        sound: 'default',
        // Bildirime dokununca uygulama açılsın
        data: { reminderId: reminder.id, url: 'yanki://reminders' },
        ...(Platform.OS === 'android' ? { channelId: 'yanki-reminders' } : {}),
      },
      // Deterministik planlama: { date } biçimi (SDK 52)
      trigger: { date: new Date(reminder.dueAt), channelId: 'yanki-reminders' } as any,
    });
    return { notificationId: id, silent: false };
  } catch (e) {
    console.warn('scheduleNotification', e);
    return { silent: true, reason: 'schedule-failed' };
  }
}

export async function cancelReminderNotification(notificationId?: string) {
  if (!notificationId) return;
  try { await Notifications.cancelScheduledNotificationAsync(notificationId); } catch {}
}

export async function createReminder(text: string, dueAt: number, options: { id?: string; timezone?: string; deliveryMode?: DeliveryMode } = {}): Promise<CreatedReminder> {
  let reminder: Reminder = {
    id: options.id || Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    text: text.trim(),
    dueAt,
    done: false,
    createdAt: Date.now(),
    ...(options.timezone ? { timezone: options.timezone } : {}),
    ...(options.deliveryMode ? { deliveryMode: options.deliveryMode } : {}),
  };
  if (options.id) {
    const existing = (await getReminders('all', true)).find((r) => r.id === options.id);
    if (existing) {
      if (existing.text !== reminder.text || existing.dueAt !== reminder.dueAt || (options.timezone && existing.timezone !== options.timezone) || (options.deliveryMode && existing.deliveryMode !== options.deliveryMode)) throw new Error('Aynı istek kimliği farklı hatırlatıcı parametreleriyle kullanıldı.');
      if (existing.notificationId) return { ...existing, notificationScheduled: true };
      reminder = existing;
    }
  }

  // Persist first: never report success if SQLite failed, and roll back an OS
  // notification if its returned ID cannot be durably recorded.
  const result = await persistThenScheduleReminder(reminder, {
    save: saveReminder,
    schedule: scheduleReminderNotification,
    cancel: cancelReminderNotification,
  });
  return { ...result.reminder, notificationScheduled: result.notificationScheduled, ...(result.scheduleResult.reason ? { notificationReason: result.scheduleResult.reason } : {}) };
}

export async function createReminderFromNaturalLanguage(input: string): Promise<CreatedReminder | null> {
  const parsed = parseReminderTime(input);
  if (!parsed) return null;
  return createReminder(parsed.text, parsed.dueAt);
}

export async function markReminderDone(id: string, done: boolean) {
  await updateReminderCompletion(id, done, {
    getReminders: () => getReminders('all'),
    updateDone: updateReminderDone,
    cancelNotification: cancelReminderNotification,
  });
}

export async function deleteReminderWithNotification(id: string) {
  const pendings = await getPendingReminders();
  const r = pendings.find((x) => x.id === id);
  // Delete the durable row first. A failed database delete must not cancel its
  // only scheduled reminder and leave the UI claiming it is still pending.
  await deleteReminder(id);
  if (r?.notificationId) await cancelReminderNotification(r.notificationId);
}

/**
 * Uygulama açılışında: zamanı geçmiş ama bildirimi kaçmış hatırlatıcılar.
 * Android bazen alarmı uygulama kapalıyken teslim eder; yine de tekrar
 * göstermemek için yalnızca son 2 saati kapsarız.
 */
export async function checkOverdueAndNotify(): Promise<Reminder[]> {
  const overdue = await getOverdueReminders();
  const recent = overdue.filter((r) => Date.now() - r.dueAt < 2 * 60 * 60 * 1000);
  return recent;
}
