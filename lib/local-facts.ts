/** Deterministic facts that should not consume an AI request or depend on network. */
export type LocalFactKind = 'time' | 'date';

const fold = (value: string) => value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/\s+/g, ' ').trim();

export function localFactIntent(input: string): LocalFactKind | null {
  const text = fold(input);
  if (/(?:^|[^a-z0-9])saat(?:imiz)?\s+(?:kac|kactir|ne|kac oldu|kac simdi)(?=$|[^a-z0-9])/u.test(text) || /(?:^|[^a-z0-9])su an(?:ki)?\s+saat(?=$|[^a-z0-9])/u.test(text)) return 'time';
  if (/(?:^|[^a-z0-9])(?:bugunun tarihi|bugun(?:un)? tarih|bugun hangi gun|bugun gunlerden ne|bugun ayin kaci|hangi tarihteyiz|tarih ne|tarih kactir)(?=$|[^a-z0-9])/u.test(text)) return 'date';
  return null;
}

const months = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const weekdays = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

export function localFactAnswer(input: string, now = Date.now()): string | null {
  const kind = localFactIntent(input);
  if (!kind) return null;
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) return null;
  if (kind === 'time') {
    const parts = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
    const hour = parts.find((part) => part.type === 'hour')?.value ?? '00';
    const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
    return `Saat ${hour}:${minute} (Türkiye saati).`;
  }
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', year: 'numeric', month: 'numeric', day: 'numeric', weekday: 'short' }).formatToParts(date);
  const year = parts.find((part) => part.type === 'year')?.value ?? '';
  const month = Number(parts.find((part) => part.type === 'month')?.value ?? 1);
  const day = Number(parts.find((part) => part.type === 'day')?.value ?? 1);
  const weekday = parts.find((part) => part.type === 'weekday')?.value ?? '';
  const weekdayIndex = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(weekday);
  return `Bugün ${day} ${months[month - 1]} ${year} ${weekdays[weekdayIndex] ?? ''}.`.replace(/\s+\./, '.');
}
