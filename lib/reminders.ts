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
import { Platform } from 'react-native';
import { Reminder } from './types';
import { saveReminder, deleteReminder, updateReminderDone, getPendingReminders, getOverdueReminders, getReminders } from './storage';
import { requestNotifications } from './permissions';
import { updateReminderCompletion } from './reminder-lifecycle';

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

// --- TR zaman ayrıştırıcı ---
// Desteklenenler:
// "10 dakika sonra", "2 saat sonra", "yarın 14:30", "bugün 18:00", "yarın sabah 9",
// "15:30'da", "30 dk sonra", "sabah 8'de"
export function parseReminderTime(input: string): { text: string; dueAt: number } | null {
  const now = new Date();
  let due: Date | null = null;
  let remainingText = input;

  const lower = input.toLowerCase();

  // 1) "X dakika/dk sonra"
  const minMatch = lower.match(/(\d+)\s*(dakika|dk|dak|minute)\s*sonra/);
  if (minMatch) {
    const mins = parseInt(minMatch[1], 10);
    if (mins > 0 && mins < 10080) { // 1 hafta
      due = new Date(now.getTime() + mins * 60 * 1000);
      remainingText = input.replace(minMatch[0], '').trim();
    }
  }

  // 2) "X saat sonra"
  if (!due) {
    const hourMatch = lower.match(/(\d+)\s*(saat|hour)\s*sonra/);
    if (hourMatch) {
      const hrs = parseInt(hourMatch[1], 10);
      due = new Date(now.getTime() + hrs * 60 * 60 * 1000);
      remainingText = input.replace(hourMatch[0], '').trim();
    }
  }

  // 3) "yarın / bugün + saat"
  if (!due) {
    const timeMatch = lower.match(/(yarın|bugün|bugun)?\s*(\d{1,2})[:.](\d{2})\s*(?:'da|'de|da|de)?/);
    if (timeMatch) {
      const dayWord = timeMatch[1];
      const hh = parseInt(timeMatch[2], 10);
      const mm = parseInt(timeMatch[3], 10);
      if (hh < 24 && mm < 60) {
        const candidate = new Date(now);
        if (dayWord?.includes('yarın')) candidate.setDate(candidate.getDate() + 1);
        candidate.setHours(hh, mm, 0, 0);
        if (candidate.getTime() > now.getTime()) {
          due = candidate;
          remainingText = input.replace(timeMatch[0], '').trim();
        } else if (dayWord && dayWord.includes('bugün')) {
          // kullanıcı "bugün 09:00" dedi ama saat geçmiş: bir sonraki güne alma,
          // dünkü saat sanılmasın diye hataya bırak
          due = null;
        } else if (!dayWord) {
          candidate.setDate(candidate.getDate() + 1);
          due = candidate;
          remainingText = input.replace(timeMatch[0], '').trim();
        }
      }
    }
  }

  // 4) "yarın sabah 9" gibi
  if (!due) {
    const simpleYarin = lower.match(/yarın\s*(?:sabah|akşam|aksam|öğle|ogle)?\s*(\d{1,2})(?::(\d{2}))?/);
    if (simpleYarin) {
      const hh = parseInt(simpleYarin[1], 10);
      const mm = simpleYarin[2] ? parseInt(simpleYarin[2], 10) : 0;
      if (hh < 24 && mm < 60) {
        const candidate = new Date(now);
        candidate.setDate(candidate.getDate() + 1);
        candidate.setHours(hh, mm, 0, 0);
        due = candidate;
        remainingText = input.replace(simpleYarin[0], '').trim();
      }
    }
  }

  // 5) "sabah 8'de" / "akşam 19:00" gibi bugün
  if (!due) {
    const todayTime = lower.match(/(?:sabah|akşam|aksam|gece|öğlen|oglen)\s*(\d{1,2})(?::(\d{2}))?/);
    if (todayTime) {
      const hh = parseInt(todayTime[1], 10);
      const mm = todayTime[2] ? parseInt(todayTime[2], 10) : 0;
      if (hh < 24 && mm < 60) {
        const candidate = new Date(now);
        // "sabah 8" saat 20:00'de söylenirse yarın sabah olmalı
        candidate.setHours(hh, mm, 0, 0);
        if (candidate.getTime() <= now.getTime()) candidate.setDate(candidate.getDate() + 1);
        due = candidate;
        remainingText = input.replace(todayTime[0], '').trim();
      }
    }
  }

  if (!due) return null;

  // Temizle: "hatırlat", "hatirlat", emojiler, fazla boşluk
  remainingText = remainingText
    .replace(/hatırlat|hatirlat|hatırlatma/gi, '')
    .replace(/^[,\s]*(da|de|için|için:?)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,\s.]+|[,\s.]+$/g, '')
    .trim();
  if (!remainingText) remainingText = input.slice(0, 60).trim();
  if (remainingText.length < 2) remainingText = 'Hatırlatma';

  return { text: remainingText, dueAt: due.getTime() };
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
  /** Bildirim izni yok → hatırlatıcı yalnızca uygulama içinde görünür */
  silent: boolean;
}

export async function scheduleReminderNotification(reminder: Reminder): Promise<ScheduleResult> {
  try {
    const visible = await notificationsVisible();
    if (!visible) return { silent: true };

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
    return { silent: true };
  }
}

export async function cancelReminderNotification(notificationId?: string) {
  if (!notificationId) return;
  try { await Notifications.cancelScheduledNotificationAsync(notificationId); } catch {}
}

export async function createReminder(text: string, dueAt: number): Promise<Reminder> {
  const reminder: Reminder = {
    id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    text: text.trim(),
    dueAt,
    done: false,
    createdAt: Date.now(),
  };
  const result = await scheduleReminderNotification(reminder);
  reminder.notificationId = result.notificationId;
  await saveReminder(reminder);
  return reminder;
}

export async function createReminderFromNaturalLanguage(input: string): Promise<Reminder | null> {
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
  if (r?.notificationId) await cancelReminderNotification(r.notificationId);
  await deleteReminder(id);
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
