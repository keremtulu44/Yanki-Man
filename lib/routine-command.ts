import type { DeliveryMode, Routine } from './types';

export function nextRoutineOccurrence(time: string, now = Date.now()): number {
  const [hours, minutes] = time.split(':').map(Number);
  const next = new Date(now);
  next.setHours(hours, minutes, 0, 0);
  if (next.getTime() <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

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

export interface RoutineSetup {
  content?: string;
  trigger?: Routine['trigger'];
  delivery?: DeliveryMode;
  action?: 'notify' | 'speak' | 'summary' | 'research';
  includePersonalContext?: boolean;
  awaiting: 'content' | 'trigger' | 'delivery' | 'personalContext' | 'ready' | 'declined';
  requestId: string;
}

function clock(text: string): string | undefined {
  const explicit = text.match(/(?:^|[^\d])([01]?\d|2[0-3]):([0-5]\d)(?!\d)/);
  if (explicit) return `${explicit[1].padStart(2, '0')}:${explicit[2]}`;
  const part = text.toLocaleLowerCase('tr-TR').match(/\b(sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s+(?:saat\s+)?([1-9]|1[0-2])(?:\s*'?(?:da|de|te|ta))?\b/u);
  if (!part) return undefined;
  let hour = Number(part[2]);
  if (/^(akşam|aksam|öğlen|oglen|öğle|ogle)$/.test(part[1]) && hour < 12) hour += 12;
  if (part[1] === 'gece' && hour === 12) hour = 0;
  return `${String(hour).padStart(2, '0')}:00`;
}

export function routineTriggerReply(text: string): Routine['trigger'] | undefined {
  const time = clock(text);
  if (time) return { type: 'time', time };
  const minutes = text.toLocaleLowerCase('tr-TR').match(/(?:her\s*)?(\d+)\s*(dk|dakika(?:da|lık)?|saat(?:te|lik)?)(?:\s+bir)?/u);
  if (minutes) {
    const amount = Number(minutes[1]) * (/saat/.test(minutes[2]) ? 60 : 1);
    return amount >= 30 && Number.isSafeInteger(amount) ? { type: 'interval', intervalMinutes: amount } : undefined;
  }
  if (/\bher\s+saat\b|\bsaatlik\b/u.test(text.toLocaleLowerCase('tr-TR'))) return { type: 'interval', intervalMinutes: 60 };
  return undefined;
}

export function routineDeliveryReply(text: string): DeliveryMode | undefined {
  const lower = text.toLocaleLowerCase('tr-TR');
  const notification = /\bbildirim(?:i|le|den| olarak)?\b/u.test(lower);
  const voice = /\b(sesli|sesle|kulaklık|kulaklik|kulaklıkta|kulaklikta|kulaklıktan|kulakliktan|kulaklığımda|kulakligimda)\b/u.test(lower);
  if (notification && voice) return undefined;
  return notification ? 'notification' : voice ? 'headphone_voice' : undefined;
}

function routineContent(text: string): string | undefined {
  const lower = text.toLocaleLowerCase('tr-TR');
  const colon = text.match(/\brutin(?:i|ini)?\s*(?:oluştur|olustur|ekle|kur|ayarla)?\s*[:：]\s*(.+)$/iu);
  if (colon) return colon[1].trim().slice(0, 1000);
  let content = text
    .replace(/\b(?:rutin(?:i|ini)?|otomasyon|oluştur|olustur|ekle|kur|ayarla|zamanla)\b/giu, ' ')
    .replace(/\bher\s+(?:sabah|akşam|aksam|gün|gun|gece|saat)\b/giu, ' ')
    .replace(/\b(?:sabah|akşam|aksam|gece|öğlen|oglen|öğle|ogle)\s+(?:saat\s+)?\d{1,2}(?:\s*'?(?:da|de|te|ta))?\b/giu, ' ')
    .replace(/(?:^|[^\d])(?:saat\s+)?(?:[01]?\d|2[0-3]):[0-5]\d(?:\s*'?(?:da|de|te|ta))?/gu, ' ')
    .replace(/\b(?:her\s*)?\d+\s*(?:dk|dakika(?:da|lık)?|saat(?:te|lik)?)(?:\s+bir)?\b/giu, ' ')
    .replace(/\b(?:bildirim(?:i|le|den)?|sesli|sesle|kulaklık|kulaklik|kulaklıkta|kulaklikta|kulaklıktan|kulakliktan|kulaklığımda|kulakligimda|olarak|ile|bir|lütfen|lutfen)\b/giu, ' ')
    .replace(/^[\s,;:.!?]+|[\s,;:.!?]+$/g, '').replace(/\s+/g, ' ').trim();
  if (!content || /^(?:bir|bana|benim|yeni|her|sabah|akşam|aksam|gün|gun|gece)$/iu.test(content)) return undefined;
  return content.slice(0, 1000);
}

export function isRoutineSetupIntent(text: string): boolean {
  const lower = text.toLocaleLowerCase('tr-TR');
  return (/(?:rutin|otomasyon)/u.test(lower) && /(?:oluştur|olustur|ekle|kur|ayarla|zamanla)/u.test(lower)) || /\bher\s+(?:sabah|akşam|aksam|gün|gun|gece|saat|\d+)/u.test(lower);
}

function needsPersonalContextConsent(pending: RoutineSetup): boolean {
  return pending.action === 'summary' && !isWeatherRoutine(pending.content || '') && pending.includePersonalContext !== true;
}

function nextField(pending: RoutineSetup): RoutineSetup['awaiting'] {
  if (!pending.content) return 'content';
  if (!pending.trigger) return 'trigger';
  if (!pending.delivery) return 'delivery';
  if (needsPersonalContextConsent(pending)) return 'personalContext';
  return 'ready';
}

/** Only a short, explicit yes/no can authorize sending private context to AI. */
export function parseRoutineContextConsent(text: string): boolean | null {
  const value = text.toLocaleLowerCase('tr-TR').trim().replace(/[.!?,;:]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^(?:evet|onaylıyorum|onayliyorum|izin veriyorum|gönderilsin|gonderilsin|paylaşabilirsin|paylasabilirsin)$/u.test(value)) return true;
  if (/^(?:hayır|hayir|istemiyorum|izin verme|izin vermiyorum|gönderme|gonderme|paylaşma|paylasma|kullanma)$/u.test(value)) return false;
  return null;
}

export function startRoutineSetup(text: string, requestId: string): RoutineSetup | null {
  if (!isRoutineSetupIntent(text)) return null;
  const content = routineContent(text);
  const trigger = routineTriggerReply(text);
  const delivery = routineDeliveryReply(text);
  const lower = text.toLocaleLowerCase('tr-TR');
  const action = /(?:araştır|arastir)/u.test(lower) ? 'research' : isWeatherRoutine(lower) || /(?:özet|ozet|brifing)/u.test(lower) ? 'summary' : undefined;
  const pending: RoutineSetup = { content, trigger, delivery, action, awaiting: 'content', requestId };
  pending.awaiting = nextField(pending);
  return pending;
}

export function advanceRoutineSetup(pending: RoutineSetup, text: string): RoutineSetup {
  const next = { ...pending };
  if (pending.awaiting === 'content') {
    if (text.trim().length >= 2) {
      next.content = text.trim().slice(0, 1000);
      const lower = text.toLocaleLowerCase('tr-TR');
      next.action = /(?:araştır|arastir)/u.test(lower) ? 'research' : isWeatherRoutine(lower) || /(?:özet|ozet|brifing)/u.test(lower) ? 'summary' : undefined;
    }
  } else if (pending.awaiting === 'trigger') next.trigger = routineTriggerReply(text);
  else if (pending.awaiting === 'delivery') next.delivery = routineDeliveryReply(text);
  else if (pending.awaiting === 'personalContext') {
    const consent = parseRoutineContextConsent(text);
    if (consent === true) next.includePersonalContext = true;
    else if (consent === false) {
      next.awaiting = 'declined';
      return next;
    }
  }
  next.awaiting = nextField(next);
  return next;
}

export function routineSetupPrompt(pending: RoutineSetup): string {
  if (pending.awaiting === 'content') return 'Rutin ne yapsın? Mesajı veya konusu söyler misin?';
  if (pending.awaiting === 'trigger') return 'Rutin ne zaman çalışsın? Kesin saat (ör. 08:00) veya en az 30 dakikalık aralık belirt.';
  if (pending.awaiting === 'delivery') return 'Rutini nasıl ileteyim: bildirim mi, kulaklıkta sesli mi?';
  if (pending.awaiting === 'personalContext') return 'Bu kişisel özet için son sohbetlerinin ve hafızandaki ilgili metinlerin bir kısmı özet üretmek üzere AI hizmetine gönderilecek. İzin veriyor musun? Yalnız “evet” veya “hayır” yanıtı ver.';
  if (pending.awaiting === 'declined') return 'Kişisel içerik AI hizmetine gönderilmeden bu özet rutini çalışamaz; izin vermediğin için rutin kurulmadı.';
  return '';
}

export function routineVoiceAvailable(delivery: DeliveryMode | undefined, privateOutput: boolean | undefined): boolean {
  return delivery === 'headphone_voice' && privateOutput === true;
}

/** Shared conservative guard: weather requests never read personal chat/memory. */
export function isWeatherRoutine(text: string): boolean {
  return /(?:^|[^\p{L}])hava(?:sı|si|yı|yi|ya|da|dan|nın|nin)?(?:$|[^\p{L}])|sıcaklık|sicaklik|yağmur|yagmur|ne\s+giyeyim|ne\s+giymeliyim|kıyafet|kiyafet/iu.test(text);
}

export function completeRoutineSetup(pending: RoutineSetup): { name: string; trigger: Routine['trigger']; delivery: DeliveryMode; content: string; action: 'notify' | 'speak' | 'summary' | 'research'; includePersonalContext?: boolean } | null {
  if (pending.awaiting !== 'ready' || !pending.content || !pending.trigger || !pending.delivery) return null;
  return {
    name: pending.content.slice(0, 100),
    trigger: pending.trigger,
    delivery: pending.delivery,
    content: pending.content,
    action: pending.action ?? (pending.delivery === 'headphone_voice' ? 'speak' : 'notify'),
    ...(pending.includePersonalContext === true ? { includePersonalContext: true } : {}),
  };
}
