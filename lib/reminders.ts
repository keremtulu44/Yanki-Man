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
import { Reminder } from './types';
import { saveReminder, deleteReminder, updateReminderDone, updateReminderDueAt, getPendingReminders, getOverdueReminders, getReminders } from './storage';
import { requestNotifications } from './permissions';
import { updateReminderCompletion } from './reminder-lifecycle';
import { persistThenScheduleReminder } from './reminder-create';
import { parseReminderTime } from './reminder-time';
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

type NativeReminderAction = {
  id: string;
  reminderId: string;
  action: 'done' | 'snooze';
  dueAt?: number;
  at?: number;
};

function nativeReminderPath(file: string): string | null {
  const dir = (FileSystem as unknown as { documentDirectory?: string | null }).documentDirectory;
  return Platform.OS === 'android' && dir ? `${dir}${file}` : null;
}

/**
 * JS→native queue for the already-running foreground media service. It lets
 * Android speak a due reminder and open a bounded mic window while the UI is
 * backgrounded. Expo notifications remain the visible delivery fallback.
 */
export async function syncNativeReminderQueue(reminders: Reminder[], voiceEnabled: boolean): Promise<void> {
  const path = nativeReminderPath(NATIVE_REMINDERS_FILE);
  if (!path) return;
  await FileSystem.writeAsStringAsync(path, JSON.stringify({
    version: 1,
    updatedAt: Date.now(),
    voiceEnabled,
    reminders: reminders.filter((r) => !r.done).map((r) => ({
      id: r.id,
      text: r.text,
      dueAt: r.dueAt,
      done: r.done,
    })),
  }));
}

/** Apply native hands-free replies once JS is foregrounded again. */
export async function reconcileNativeReminderActions(): Promise<void> {
  const path = nativeReminderPath(NATIVE_REMINDER_ACTIONS_FILE);
  if (!path) return;
  try {
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists) return;
    const parsed = JSON.parse(await FileSystem.readAsStringAsync(path));
    const actions: NativeReminderAction[] = Array.isArray(parsed?.actions) ? parsed.actions : [];
    const all = await getReminders('all');
    for (const action of actions) {
      const reminder = all.find((item) => item.id === action.reminderId);
      if (!reminder || reminder.done) continue;
      if (action.action === 'done') {
        await updateReminderDone(reminder.id, true);
        await cancelReminderNotification(reminder.notificationId);
      } else if (action.action === 'snooze' && Number.isFinite(action.dueAt) && (action.dueAt as number) > Date.now()) {
        await updateReminderDueAt(reminder.id, action.dueAt as number);
        await cancelReminderNotification(reminder.notificationId);
        // Native service owns the next Android voice prompt; do not schedule a
        // second Expo alarm that could duplicate the spoken reminder.
      }
    }
    await FileSystem.deleteAsync(path, { idempotent: true });
  } catch (error) {
    // Keep the action file so a transient SQLite/file error can be retried.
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
  const l = text.toLowerCase();
  return (
    l.includes('hatırlat') ||
    l.includes('hatirlat') ||
    l.includes('reminder') ||
    l.startsWith('hatırla') ||
    (/(\d+)\s*(dakika|dk|saat)\s*sonra/.test(l) && l.length < 80)
  );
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

export type CreatedReminder = Reminder & { notificationScheduled: boolean }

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

export async function createReminder(text: string, dueAt: number): Promise<CreatedReminder> {
  const reminder: Reminder = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    text: text.trim(),
    dueAt,
    done: false,
    createdAt: Date.now(),
  };

  // Persist first: never report success if SQLite failed, and roll back an OS
  // notification if its returned ID cannot be durably recorded.
  const result = await persistThenScheduleReminder(reminder, {
    save: saveReminder,
    schedule: scheduleReminderNotification,
    cancel: cancelReminderNotification,
  });
  return { ...result.reminder, notificationScheduled: result.notificationScheduled };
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
