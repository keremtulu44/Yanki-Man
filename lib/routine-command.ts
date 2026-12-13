import type { Routine } from './types';

/** Parse only routines with an explicit clock time or interval; never invent 20:00. */
export function parseRoutineCommand(input: string): Partial<Routine> | null {
  const lower = input.toLocaleLowerCase('tr-TR');
  if (!lower.includes('rutin') && !lower.includes('otomasyon') && !lower.includes('her ') && !lower.includes('zamanla')) return null;
  const timeMatch = input.match(/(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
  let trigger: Routine['trigger'] | null = null;
  if (timeMatch) trigger = { type: 'time', time: `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` };
  else if (lower.includes('her saat') || lower.includes('saatlik')) trigger = { type: 'interval', intervalMinutes: 60 };
  else {
    const intervalMatch = lower.match(/(?:her\s*)?(\d+)\s*dakika(?:da|lık)?/);
    if (intervalMatch && Number(intervalMatch[1]) >= 30) trigger = { type: 'interval', intervalMinutes: Number(intervalMatch[1]) };
  }
  if (!trigger) return null;

  const name = input.replace(/rutin|oluştur|olustur|ekle|her|gün|akşam|sabah|saat|dakika/giu, '').trim().slice(0, 40) || 'Yeni Rutin';
  return {
    name,
    description: input.slice(0, 100),
    icon: 'sparkles',
    trigger,
    actions: [{ type: 'notify', content: input.slice(0, 80) }],
    enabled: true,
  };
}
