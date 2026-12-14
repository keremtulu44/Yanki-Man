/**
 * Separate a clearly independent follow-up from an explicit reminder clause.
 * This deliberately splits only after the reminder verb: "su içmeyi hatırlat ve
 * notlarıma bak" must not store the note question as reminder text.
 */
export function splitReminderRequest(input: string): { reminder: string; followUp: string } | null {
  const match = input.match(/^(.*?)\bhat[ıi]rlat\s*[,;]?\s*(?:ve|ayrıca|ayrica|bir de|bu arada)\s+([\s\S]+)$/iu);
  const noun = match ? null : input.match(/^(.*?)\b(hat[ıi]rlat(?:ma|[ıi]c[ıi])\s+(?:kur|ekle|oluştur|olustur|ayarla))\s*[,;]?\s*(?:ve|ayrıca|ayrica|bir de|bu arada)\s+([\s\S]+)$/iu);
  const prefix = !match && !noun ? input.match(/^(.*?)\b(hat[ıi]rlat(?:ma|[ıi]c[ıi])\s+(?:kur|ekle|oluştur|olustur|ayarla))\s*[:：]\s*(.+?)\s*[,;]?\s*(?:ve|ayrıca|ayrica|bir de|bu arada)\s+([\s\S]+)$/iu) : null;
  const independent = (text: string) => /\b(?:not|kayıt|kayit|takip|gözlem|gozlem|rutin|otomasyon|araştır|arastir)|[?؟]|\b(?:nasıl|nasil|neden|niye|hangi|ne)\b/iu.test(text);
  if (!match && !noun && (!prefix || !independent(prefix[4]))) return null;
  const reminder = match ? match[1].trim() + ' hatırlat' : noun ? `${noun[1].trim()} ${noun[2]}`.trim() : `${prefix![1].trim()} ${prefix![2]}: ${prefix![3].trim()}`.trim();
  const followUp = (match ? match[2] : noun ? noun[3] : prefix![4]).trim().replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, '');
  return reminder && followUp ? { reminder, followUp } : null;
}

/** A read/question about reminders must never create a new one. */
export function isReminderCreateIntent(text: string): boolean {
  const t = text.toLocaleLowerCase('tr-TR').trim();
  const readRequest = /(hatırlatıcılar|hatirlaticilar|reminders|hatırlatıcılarım|hatirlaticilarim)/.test(t)
    && /(göster|goster|listele|bak|oku|neler|hangi|var mı|var mi|özet|ozet|kontrol|kaç|kac)/.test(t);
  if (readRequest || /hat[ıi]rlatma(?:$|[^\p{L}])/u.test(t) && !/hat[ıi]rlatma\s+(?:kur|ekle|oluştur|olustur|ayarla)(?=$|[^\p{L}])/u.test(t)) return false;
  if (/(hat[ıi]rlat(?=$|[^\p{L}]|[ıi]r\s|abilir)|hat[ıi]rlatma (?:kur|ekle|oluştur|olustur|ayarla)(?=$|[^\p{L}])|hat[ıi]rlat[ıi]c[ıi].*(?:kur|ekle|oluştur|olustur|ayarla)(?=$|[^\p{L}])|reminder.*(?:set|create))/u.test(t)) return true;
  // Keep the existing terse "30 dk sonra çay" shorthand, but not questions.
  return /\d+\s*(dakika|dk|saat)\s*sonra/.test(t) && t.length < 80 &&
    !/(\?|\bne\b|neler|hangi|var mı|var mi|kaç|kac|yapacağım|yapacagim)/.test(t);
}

/** Pure Turkish natural-language reminder date/time parsing. */
// --- TR zaman ayrıştırıcı ---
// Desteklenenler:
// "10 dakika sonra", "2 saat sonra", "yarın 14:30", "bugün 18:00", "yarın sabah 9",
// "15:30'da", "30 dk sonra", "sabah 8'de"
function reminderDate(input: string, now: Date): { remainingText: string; dueAt: number } | null {
  let due: Date | null = null;
  let remainingText = input;

  const lower = input.toLocaleLowerCase('tr-TR');
  const withoutMatch = (match: RegExpMatchArray) => {
    const index = lower.indexOf(match[0]);
    return index < 0 ? input : `${input.slice(0, index)} ${input.slice(index + match[0].length)}`;
  };

  // 1) "X dakika/dk sonra"
  const minMatch = lower.match(/(\d+)\s*(dakika|dk|dak|minute)\s*sonra/);
  if (minMatch) {
    const mins = parseInt(minMatch[1], 10);
    if (mins > 0 && mins < 10080) { // 1 hafta
      due = new Date(now.getTime() + mins * 60 * 1000);
      remainingText = withoutMatch(minMatch).trim();
    } else return null;
  }

  // 2) "X saat sonra"
  if (!due) {
    const hourMatch = lower.match(/(\d+)\s*(saat|hour)\s*sonra/);
    if (hourMatch) {
      const hrs = parseInt(hourMatch[1], 10);
      const time = now.getTime() + hrs * 60 * 60 * 1000;
      if (hrs <= 0 || !Number.isFinite(new Date(time).getTime())) return null;
      due = new Date(time);
      remainingText = withoutMatch(hourMatch).trim();
    }
  }

  // Saat ifadesini tek seferde ayrıştır: gün ve gün bölümü saatten ayrı
  // düşerse "yarın akşam 8:00" yanlışlıkla bugün sabah kurulabiliyordu.
  if (!due) {
    const clock = lower.match(/(?:^|[^\d])((?:(yarın|yarin|bugün|bugun)\s*)?(?:(sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s*)?(\d{1,2})[:.](\d{2})(?![\d:])\s*(?:'da|'de|da|de)?)/u);
    const simple = clock ? null : lower.match(/(?:^|[^\p{L}\d])((?:(yarın|yarin|bugün|bugun)\s*)?(sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s*(\d{1,2})(?![\d:.])\s*(?:'da|'de|da|de)?)/u)
      ?? lower.match(/(?:^|[^\p{L}\d])((yarın|yarin|bugün|bugun)\s+(\d{1,2})(?![\d:.])\s*(?:'da|'de|da|de)?)/u);
    const match = clock ?? simple;
    if (match) {
      const day = match[2];
      const isDayOnly = !clock && match.length === 4;
      const part = isDayOnly ? undefined : match[3];
      let hour = Number(isDayOnly ? match[3] : match[4]);
      const minute = clock ? Number(match[5]) : 0;
      if (hour > 23 || minute > 59) return null;
      if (part && /^(akşam|aksam|öğlen|oglen|öğle|ogle)$/.test(part) && hour >= 1 && hour <= 11) hour += 12;
      const candidate = new Date(now);
      if (day === 'yarın' || day === 'yarin') candidate.setDate(candidate.getDate() + 1);
      candidate.setHours(hour, minute, 0, 0);
      if (candidate.getTime() <= now.getTime()) {
        if (day === 'bugün' || day === 'bugun' || day === 'yarın' || day === 'yarin') return null;
        candidate.setDate(candidate.getDate() + 1);
      }
      due = candidate;
      const index = lower.indexOf(match[1], match.index ?? 0);
      remainingText = `${input.slice(0, index)} ${input.slice(index + match[1].length)}`.trim();
    }
  }

  return due ? { remainingText, dueAt: due.getTime() } : null;
}

function reminderSubject(input: string): string {
  return input
    .replace(/\bhat[ıi]rlat[ıi]c[ıi]\s+(?:kur|ekle|oluştur|olustur|ayarla)\b/giu, '')
    .replace(/\bhat[ıi]rlatma\s+(?:kur|ekle|oluştur|olustur|ayarla)\b/giu, '')
    .replace(/\bhat[ıi]rlat(?:ma)?\b/giu, '')
    .replace(/^\s*(?:(?:bana|lütfen|lutfen)\s+)?(?:(?:şunu|sunu|bunu)\s*[:,]?\s*)?/iu, '')
    .replace(/^[,\s]*(da|de|için|için:?)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, '')
    .trim();
}

export function parseReminderTime(input: string, now = new Date()): { text: string; dueAt: number } | null {
  const date = reminderDate(input, now);
  if (!date) return null;
  const text = reminderSubject(date.remainingText);
  return text.length >= 2 ? { text, dueAt: date.dueAt } : null;
}

/** Explain a failed natural-language reminder without inventing a time or subject. */
export function reminderInputProblem(input: string): 'text' | 'time' | 'invalid_time' {
  const lower = input.toLocaleLowerCase('tr-TR');
  const subject = cleanReminderSetupSubject(lower).replace(/[\s,;:.!?]+/g, '').trim();
  if (!hasReminderTimeExpression(input)) return subject ? 'time' : 'text';
  if (!subject) return 'text';
  return 'invalid_time';
}

function hasReminderTimeExpression(input: string): boolean {
  const lower = input.toLocaleLowerCase('tr-TR');
  return /\d+\s*(?:dakika|dk|dak|saat|hour|minute)\s*sonra/u.test(lower) || /(?:^|[^\d])\d{1,2}[:.]\d{2}(?!\d)/u.test(lower) || /\b(?:yarın|yarin|bugün|bugun|sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s*\d{1,2}\b/u.test(lower);
}

function stripReminderTime(input: string): string {
  return reminderSubject(input)
    .replace(/\d+\s*(?:dakika|dk|dak|saat|hour|minute)\s*sonra/giu, '')
    .replace(/(?:yarın|yarin|bugün|bugun)?\s*(?:sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)?\s*\d{1,2}[:.]\d{2}(?:\s*'?(?:da|de|te|ta))?/giu, '')
    .replace(/(?:yarın|yarin|bugün|bugun|sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s*\d{1,2}(?:\s*'?(?:da|de|te|ta))?/giu, '');
}

function cleanReminderSetupSubject(input: string): string {
  const subject = reminderSubject(stripReminderTime(input));
  return /^(?:bir|bana|şunu|sunu|bunu|için|lütfen|lutfen)$/iu.test(subject) ? '' : subject;
}

export interface ReminderSetup { text?: string; dueAt?: number; awaiting: 'text' | 'time'; requestId: string; invalidTime?: boolean }

function reminderSetupField(pending: ReminderSetup): ReminderSetup['awaiting'] {
  return pending.text ? 'time' : 'text';
}

export function startReminderSetup(input: string, requestId: string, now = new Date()): ReminderSetup {
  const date = reminderDate(input, now);
  const text = date ? reminderSubject(date.remainingText) : cleanReminderSetupSubject(input);
  const pending: ReminderSetup = { text: text.length >= 2 ? text : undefined, dueAt: date?.dueAt, awaiting: 'text', requestId, invalidTime: !date && hasReminderTimeExpression(input) };
  pending.awaiting = reminderSetupField(pending);
  return pending;
}

export function advanceReminderSetup(pending: ReminderSetup, input: string, now = new Date()): ReminderSetup {
  const date = reminderDate(input, now);
  const rawText = reminderSubject(input);
  const subject = date ? reminderSubject(date.remainingText) : cleanReminderSetupSubject(input);
  const next: ReminderSetup = { ...pending, ...(date ? { dueAt: date.dueAt, invalidTime: false } : {}) };
  if (pending.awaiting === 'text' && subject.length >= 2) next.text = subject;
  else if (pending.awaiting === 'time' && date && subject.length >= 2) next.text = subject;
  if (!date && (hasReminderTimeExpression(input) || pending.awaiting === 'time' && !rawText)) next.invalidTime = true;
  next.awaiting = reminderSetupField(next);
  return next;
}

export function reminderSetupPrompt(pending: ReminderSetup): string {
  if (pending.awaiting === 'text') return 'Ne hatırlatmamı istersin?';
  return pending.invalidTime ? 'Geçerli ve gelecekte bir saat belirtir misin? Örneğin yarın 09:00.' : 'Ne zaman hatırlatayım? Örneğin 10 dakika sonra veya yarın 09:00.';
}

