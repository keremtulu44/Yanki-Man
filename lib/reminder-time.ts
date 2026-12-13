/**
 * Separate a clearly independent follow-up from an explicit reminder clause.
 * This deliberately splits only after the reminder verb: "su içmeyi hatırlat ve
 * notlarıma bak" must not store the note question as reminder text.
 */
export function splitReminderRequest(input: string): { reminder: string; followUp: string } | null {
  const match = input.match(/^(.*?)\bhat[ıi]rlat\s*[,;]?\s*(?:ve|ayrıca|ayrica|bir de|bu arada)\s+([\s\S]+)$/iu);
  if (!match) return null;
  const reminder = match[1].trim() + ' hatırlat';
  const followUp = match[2].trim().replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, '');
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
export function parseReminderTime(input: string): { text: string; dueAt: number } | null {
  const now = new Date();
  let due: Date | null = null;
  let remainingText = input;

  const lower = input.toLowerCase();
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
    }
  }

  // 2) "X saat sonra"
  if (!due) {
    const hourMatch = lower.match(/(\d+)\s*(saat|hour)\s*sonra/);
    if (hourMatch) {
      const hrs = parseInt(hourMatch[1], 10);
      due = new Date(now.getTime() + hrs * 60 * 60 * 1000);
      remainingText = withoutMatch(hourMatch).trim();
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
          remainingText = withoutMatch(timeMatch).trim();
        } else if (dayWord && dayWord.includes('bugün')) {
          // kullanıcı "bugün 09:00" dedi ama saat geçmiş: bir sonraki güne alma,
          // dünkü saat sanılmasın diye hataya bırak
          due = null;
        } else if (!dayWord) {
          candidate.setDate(candidate.getDate() + 1);
          due = candidate;
          remainingText = withoutMatch(timeMatch).trim();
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
        remainingText = withoutMatch(simpleYarin).trim();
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
        remainingText = withoutMatch(todayTime).trim();
      }
    }
  }

  if (!due) return null;

  // Temizle: "hatırlat", "hatirlat", emojiler, fazla boşluk
  remainingText = remainingText
    .replace(/hatırlatma|hatırlat|hatirlat/gi, '')
    // First-person request wrappers are command syntax, not the reminder body.
    .replace(/^\s*(?:(?:bana)\s+)?(?:(?:şunu|sunu|bunu)\s*[:,]?\s*)?/iu, '')
    .replace(/^[,\s]*(da|de|için|için:?)\s+/gi, '')
    .replace(/\s+/g, ' ')
    .replace(/^[,;:.!?\s]+|[,;:.!?\s]+$/g, '')
    .trim();
  // Do not silently turn a time-only request into a reminder whose text is
  // just the original command. Ask for the missing reminder content instead.
  if (remainingText.length < 2) return null;

  return { text: remainingText, dueAt: due.getTime() };
}

