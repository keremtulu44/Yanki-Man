import type { WatchSource } from './types';

export interface WatchThresholdInput {
  value: number;
  unit: '%' | '°C';
  direction: 'both';
}

export interface ParsedWatchCommand {
  query: string;
  source: WatchSource;
  intervalMinutes?: number;
  threshold?: WatchThresholdInput;
}

function parseInterval(text: string): number | undefined {
  const match = text.match(/(?:her\s*)?(\d+)\s*(dk|dakika(?:da|lık)?|saat(?:te|lik)?)\b/i);
  if (match) {
    const amount = Number(match[1]);
    const unit = match[2].toLocaleLowerCase('tr-TR');
    return /saat/.test(unit) ? amount * 60 : amount;
  }
  if (/her\s+saat|saatlik/i.test(text)) return 60;
  if (/günlük|her\s+gün/i.test(text)) return 1440;
  return undefined;
}

export function parseWatchThreshold(input: string): WatchThresholdInput | undefined {
  const text = input.toLocaleLowerCase('tr-TR').replace(',', '.');
  const prefixPercent = text.match(/%\s*([+-]?\d+(?:\.\d+)?)/);
  const spokenPercent = text.match(/yüzde\s*([+-]?\d+(?:\.\d+)?)/i);
  const explicit = text.match(/([+-]?\d+(?:\.\d+)?)\s*(%|°\s*c|derece(?:\s*c)?)/i);
  const value = Number(prefixPercent?.[1] ?? spokenPercent?.[1] ?? explicit?.[1]);
  if (!Number.isFinite(value) || value <= 0) return undefined;
  const unit = prefixPercent || spokenPercent || explicit?.[2]?.startsWith('%') ? '%' : explicit ? '°C' : undefined;
  if (!unit) return undefined;
  return { value, unit, direction: 'both' };
}

export function parseWatchIntervalReply(input: string): number | undefined {
  return parseInterval(input);
}

export function parseWatchCommand(input: string): ParsedWatchCommand | null {
  const lower = input.toLocaleLowerCase('tr-TR');
  // Only imperative phrases trigger a write. 'takip ettiğim' / 'izlediğim' are reads.
  const command = /(?:takip et|izle|gözlemle|watch|follow)(?=$|[^\p{L}])/iu;
  if (!command.test(lower)) return null;

  const intervalMinutes = parseInterval(lower);
  const threshold = parseWatchThreshold(lower);
  let source: WatchSource = 'web';
  if (lower.includes('telegram')) source = 'telegram';
  else if (lower.includes('bildirim') || lower.includes('whatsapp') || lower.includes('sms')) source = 'notification';

  let query = input
    .replace(command, ' ')
    .replace(/\b(?:şunu|bunu|onu|lütfen|lutfen|her|bir)\b/giu, ' ')
    .replace(/\b\d+\s*(?:dk|dakika(?:da|lık)?|saat(?:te|lik)?)\b/giu, ' ')
    .replace(/\b(?:günlük|saatlik|çeyrek saat)\b/giu, ' ')
    .replace(/%\s*[+-]?\d+(?:[.,]\d+)?/giu, ' ')
    .replace(/yüzde\s*[+-]?\d+(?:[.,]\d+)?/giu, ' ')
    .replace(/(?:yüzde\s*)?[+-]?\d+(?:[.,]\d+)?\s*(?:%|°\s*C|derece(?:\s*C)?)/giu, ' ')
    .replace(/\bdeğiş(?:ince|tiğinde|iminde)\b/giu, ' ')
    .replace(/^[,\s]+|[,\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return { query, source, intervalMinutes, threshold };
}
