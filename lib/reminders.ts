/**
 * Yankı - Hatırlatıcılar
 * Doğal dil TR zaman ayrıştırma + expo-notifications planlama
 */
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';
import { Reminder } from './types';
import { saveReminder, deleteReminder, updateReminderDone, getPendingReminders } from './storage';

// Bildirim davranışı
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export async function requestNotificationPermissions(): Promise<boolean> {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('yanki-reminders', {
      name: 'Yankı Hatırlatıcılar',
      importance: Notifications.AndroidImportance.HIGH,
      sound: 'default',
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  if (!Device.isDevice) return true; // simulator
  const { status: existing } = await Notifications.getPermissionsAsync();
  if (existing === 'granted') return true;
  const { status } = await Notifications.requestPermissionsAsync();
  return status === 'granted';
}

// --- TR zaman ayrıştırıcı ---
// Desteklenenler:
// "10 dakika sonra", "2 saat sonra", "yarın 14:30", "bugün 18:00", "yarın sabah 9", "15:30'da", "30 dk sonra"
export function parseReminderTime(input: string): { text: string; dueAt: number } | null {
  const now = new Date();
  let due: Date | null = null;
  let remainingText = input;

  const lower = input.toLowerCase();

  // 1) "X dakika/dk sonra"
  const minMatch = lower.match(/(\d+)\s*(dakika|dk|minute)\s*sonra/);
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
    const timeMatch = lower.match(/(yarın|bugün|bugun)?\s*(\d{1,2})[:\.](\d{2})\s*(?:'da|'de|da|de)?/);
    if (timeMatch) {
      const dayWord = timeMatch[1];
      const hh = parseInt(timeMatch[2], 10);
      const mm = parseInt(timeMatch[3], 10);
      if (hh < 24 && mm < 60) {
        due = new Date(now);
        if (dayWord?.includes('yarın')) due.setDate(due.getDate() + 1);
        due.setHours(hh, mm, 0, 0);
        if (due.getTime() <= now.getTime()) {
          // geçmiş saat → yarına al (eğer bugün demediyse)
          if (!dayWord || !dayWord.includes('bugün')) due.setDate(due.getDate() + 1);
          else due = null;
        }
        if (due) remainingText = input.replace(timeMatch[0], '').trim();
      }
    }
  }

  // 4) "yarın sabah 9" gibi
  if (!due) {
    const simpleYarin = lower.match(/yarın\s*(?:sabah|akşam)?\s*(\d{1,2})(?:[:\.](\d{2}))?/);
    if (simpleYarin) {
      const hh = parseInt(simpleYarin[1], 10);
      const mm = simpleYarin[2] ? parseInt(simpleYarin[2], 10) : 0;
      due = new Date(now);
      due.setDate(due.getDate() + 1);
      due.setHours(hh, mm, 0, 0);
      remainingText = input.replace(simpleYarin[0], '').trim();
    }
  }

  // 5) "sabah 8'de" / "akşam 19:00" gibi bugün
  if (!due) {
    const todayTime = lower.match(/(?:sabah|akşam|aksam|gece|öğlen)?\s*(\d{1,2})[:\.](\d{2})/);
    if (todayTime) {
      const hh = parseInt(todayTime[1], 10);
      const mm = parseInt(todayTime[2], 10);
      const candidate = new Date(now);
      candidate.setHours(hh, mm, 0, 0);
      if (candidate.getTime() > now.getTime()) {
        due = candidate;
        remainingText = input.replace(todayTime[0], '').trim();
      }
    }
  }

  if (!due) return null;

  // Temizle: "hatırlat", "hatirlat", emojiler, fazla boşluk
  remainingText = remainingText
    .replace(/hatırlat|hatirlat|hatırlatma/gi, '')
    .replace(/^(da|de|için|için:?)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!remainingText) remainingText = input.slice(0, 60);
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
    /(\d+)\s*(dakika|dk|saat)\s*sonra/.test(l) && l.length < 80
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
export async function scheduleReminderNotification(reminder: Reminder): Promise<string | undefined> {
  try {
    const hasPerm = await requestNotificationPermissions();
    if (!hasPerm) return undefined;

    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: '🔔 Yankı Hatırlatıyor',
        body: reminder.text,
        sound: 'default',
        data: { reminderId: reminder.id },
      },
      trigger: new Date(reminder.dueAt) as any, // date trigger
    });
    return id;
  } catch (e) {
    console.warn('scheduleNotification', e);
    return undefined;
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
  reminder.notificationId = await scheduleReminderNotification(reminder);
  await saveReminder(reminder);
  return reminder;
}

export async function createReminderFromNaturalLanguage(input: string): Promise<Reminder | null> {
  const parsed = parseReminderTime(input);
  if (!parsed) return null;
  return createReminder(parsed.text, parsed.dueAt);
}

export async function markReminderDone(id: string, done: boolean) {
  await updateReminderDone(id, done);
  if (done) {
    // bildirim iptal et (zaten geçti ama)
    const pendings = await getPendingReminders();
    const r = pendings.find((x) => x.id === id);
    if (r?.notificationId) await cancelReminderNotification(r.notificationId);
  }
}

export async function deleteReminderWithNotification(id: string) {
  const pendings = await getPendingReminders();
  const r = pendings.find((x) => x.id === id);
  if (r?.notificationId) await cancelReminderNotification(r.notificationId);
  await deleteReminder(id);
}

// App foreground'da overdue kontrolü (bildirim + ses)
import { getOverdueReminders as getOverdue } from './storage';
export async function checkOverdueAndNotify(): Promise<Reminder[]> {
  const overdue = await getOverdue();
  return overdue;
}
