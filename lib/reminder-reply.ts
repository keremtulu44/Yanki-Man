/** Pure, testable interpretation of the short reply window after a reminder. */
export type ReminderReplyAction =
  | { type: 'done' }
  | { type: 'snooze'; minutes: number }
  | { type: 'unknown' };

export function normalizeReminderReply(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseReminderReply(text: string): ReminderReplyAction {
  const normalized = normalizeReminderReply(text);
  if (!normalized) return { type: 'unknown' };

  // Snooze wins over affirmative words in mixed utterances ("evet, sonra").
  const snoozeIntent = /\b(ertele|sonra|tekrar hatirlat|bir daha|daha sonra|birazdan)\b/.test(normalized);
  const minuteMatch = normalized.match(/\b(\d+)\s*(dakika|dk)\b/);
  if (snoozeIntent || minuteMatch) {
    const minutes = Math.min(24 * 60, Math.max(1, Number(minuteMatch?.[1] ?? 10)));
    return { type: 'snooze', minutes };
  }

  if (/\b(aldim|alindi|yaptim|tamamladim|bitti|evet|tamam|oldu)\b/.test(normalized)) {
    return { type: 'done' };
  }
  return { type: 'unknown' };
}
