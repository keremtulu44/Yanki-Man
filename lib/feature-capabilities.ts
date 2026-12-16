import type { CapabilityResult, CapabilityStatus } from './capabilities';
import type { DeliveryMode, Reminder, Routine, WatchItem } from './types';
import { isWeatherRoutine } from './routine-command';
export type { DeliveryMode } from './types';

export const FEATURE_CAPABILITY_IDS = ['reminder.create', 'research.start', 'observer.create', 'routine.create'] as const;
export type FeatureCapabilityId = (typeof FEATURE_CAPABILITY_IDS)[number];

export type FeatureEffect = 'read' | 'write' | 'background' | 'external';
export type FeatureRequirement = 'db' | 'network' | 'notificationPermission' | 'exactAlarm' | 'microphone' | 'tts';

export interface FeatureParamDef {
  type: 'string' | 'number' | 'boolean' | 'object';
  required?: boolean;
  maxLength?: number;
  min?: number;
  max?: number;
  integer?: boolean;
  enum?: readonly string[];
  fields?: Record<string, FeatureParamDef>;
}

export interface FeatureCapabilityDefinition {
  id: FeatureCapabilityId;
  actionId: FeatureCapabilityId;
  title: string;
  examples: readonly string[];
  effect: FeatureEffect;
  requires: readonly FeatureRequirement[];
  params: Record<string, FeatureParamDef>;
  resultSchema: { statuses: readonly CapabilityStatus[]; includesSourceIdentity: boolean };
}

export interface ReminderCreateParams {
  text: string;
  dueAt: number;
  timezone: string;
  deliveryMode: DeliveryMode;
}
export interface ResearchStartParams { query: string }
export interface ObserverCreateParams {
  query: string;
  source: 'web';
  intervalMinutes: number;
  threshold: { value: number; unit: '%' | '°C'; direction: 'both' };
}
export interface RoutineCreateParams {
  name: string;
  trigger: { type: 'time'; time: string } | { type: 'interval'; intervalMinutes: number };
  delivery: DeliveryMode;
  content: string;
  action: 'notify' | 'speak' | 'summary' | 'research';
  includePersonalContext?: boolean;
}

export interface FeatureParams {
  'reminder.create': ReminderCreateParams;
  'research.start': ResearchStartParams;
  'observer.create': ObserverCreateParams;
  'routine.create': RoutineCreateParams;
}

export interface ReminderOutcome {
  reminder: Reminder;
  notificationScheduled: boolean;
  notificationReason?: 'permission' | 'schedule-failed';
  voiceEnabled?: boolean;
}
export interface ResearchOutcome { id: string; persistentId?: string; query: string; status?: 'idle' | 'searching' | 'analyzing' | 'done' | 'error' }
export interface FeatureRunners {
  reminder?: (params: ReminderCreateParams, requestId?: string) => Promise<ReminderOutcome>;
  research?: (params: ResearchStartParams, requestId?: string) => Promise<ResearchOutcome>;
  observer?: (params: ObserverCreateParams, requestId?: string) => Promise<WatchItem>;
  routine?: (params: RoutineCreateParams, requestId?: string) => Promise<Routine>;
}

const resultSchema = { statuses: ['completed', 'scheduled', 'needs_input', 'needs_permission', 'not_found', 'partial', 'failed', 'running'] as const, includesSourceIdentity: true };

export const FEATURE_CAPABILITIES: Readonly<Record<FeatureCapabilityId, FeatureCapabilityDefinition>> = {
  'reminder.create': {
    id: 'reminder.create', actionId: 'reminder.create', title: 'Hatırlatıcı kur',
    examples: ['10 dakika sonra su içmeyi hatırlat', 'Yarın 09:00 toplantı için hatırlatıcı kur'],
    effect: 'write', requires: ['db', 'notificationPermission', 'exactAlarm'],
    params: { text: { type: 'string', required: true, maxLength: 500 }, dueAt: { type: 'string', required: true }, timezone: { type: 'string', required: true }, deliveryMode: { type: 'string', required: true } },
    resultSchema,
  },
  'research.start': {
    id: 'research.start', actionId: 'research.start', title: 'Kalıcı araştırma işi başlat',
    examples: ['Araştırma işi başlat: güneş enerjisi'],
    effect: 'external', requires: ['db', 'network'],
    params: { query: { type: 'string', required: true, maxLength: 500 } }, resultSchema,
  },
  'observer.create': {
    id: 'observer.create', actionId: 'observer.create', title: 'Gözlemci takibi kur',
    examples: ['Doları takip et', 'Doları 30 dakikada bir %2 değişince takip et'],
    effect: 'background', requires: ['db', 'network', 'notificationPermission'],
    params: {
      query: { type: 'string', required: true, maxLength: 300 }, source: { type: 'string' }, intervalMinutes: { type: 'number', required: true },
      threshold: { type: 'object', required: true, fields: { value: { type: 'number', required: true }, unit: { type: 'string', required: true }, direction: { type: 'string', required: true } } },
    }, resultSchema,
  },
  'routine.create': {
    id: 'routine.create', actionId: 'routine.create', title: 'Rutin kur',
    examples: ['Her sabah 08:00 rutin oluştur', 'Her 60 dakikada bir bildirim rutini ekle'],
    effect: 'background', requires: ['db', 'notificationPermission', 'tts'],
    params: {
      name: { type: 'string', required: true, maxLength: 100 },
      trigger: { type: 'object', required: true, fields: { type: { type: 'string', required: true }, time: { type: 'string' }, intervalMinutes: { type: 'number' } } },
      delivery: { type: 'string', required: true }, content: { type: 'string', required: true, maxLength: 1000 },
      action: { type: 'string', required: true }, includePersonalContext: { type: 'boolean' },
    }, resultSchema,
  },
};

export function isFeatureCapability(id: string): id is FeatureCapabilityId {
  return (FEATURE_CAPABILITY_IDS as readonly string[]).includes(id);
}

export function featureRequestId(kind: 'reminder' | 'research' | 'observer' | 'routine', requestId?: string): string | undefined {
  return requestId?.trim() ? `feature-${kind}-${requestId.trim().slice(0, 120)}` : undefined;
}

/** Only an explicit persistent job command is separate from quick chat research. */
export function persistentResearchQuery(input: string): string | null {
  const match = input.trim().match(/^(?:(?:kalıcı|kalici)\s+)?araştırma(?:\s+i[şs]i)?\s+başlat\s*[:\-]?\s*(.+)$/iu)
    ?? input.trim().match(/^(?:(?:kalıcı|kalici)\s+)?arastirma(?:\s+isi)?\s+baslat\s*[:\-]?\s*(.+)$/iu);
  return match?.[1]?.trim() || null;
}

export function deviceTimeZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}

export function validTimeZone(value: string): boolean {
  if (!value || value.length > 100 || !/^[A-Za-z][A-Za-z0-9_+./-]*$/.test(value)) return false;
  try { new Intl.DateTimeFormat('en', { timeZone: value }).format(); return true; } catch { return false; }
}

function plain(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function dateMillis(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && Number.isSafeInteger(value) && value > 0 && value <= 8_640_000_000_000_000 ? value : undefined;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return undefined;
  const local = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/)!;
  const [, y, m, d, h, min, sec] = local;
  const days = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
  if (Number(m) < 1 || Number(m) > 12 || Number(d) < 1 || Number(d) > days || Number(h) > 23 || Number(min) > 59 || Number(sec ?? 0) > 59) return undefined;
  return date.getTime();
}

export type FeatureValidation =
  | { ok: true; params: Record<string, unknown> }
  | { ok: false; error: string; field?: string; missing?: boolean };

const missing = (field: string): FeatureValidation => ({ ok: false, error: `eksik parametre: ${field}`, field, missing: true });
const invalid = (field: string, reason: string): FeatureValidation => ({ ok: false, error: `${field}: ${reason}`, field });

function objectFields(input: Record<string, unknown>, schema: Record<string, FeatureParamDef>, prefix = ''): FeatureValidation {
  for (const key of Object.keys(input)) if (!Object.prototype.hasOwnProperty.call(schema, key)) return invalid(prefix + key, 'bilinmeyen parametre');
  for (const [key, field] of Object.entries(schema)) {
    const value = input[key];
    if (value === undefined || value === null) {
      if (field.required) return missing(prefix + key);
      continue;
    }
    if (field.type === 'object') {
      if (!plain(value)) return invalid(prefix + key, 'nesne olmalı');
      const nested = objectFields(value, field.fields ?? {}, `${prefix}${key}.`);
      if (!nested.ok) return nested;
    } else if (field.type === 'string') {
      if (typeof value !== 'string' || (field.maxLength && value.length > field.maxLength)) return invalid(prefix + key, 'geçersiz metin');
      if (field.required && !value.trim()) return missing(prefix + key);
      if (field.enum && !field.enum.includes(value)) return invalid(prefix + key, 'geçersiz değer');
    } else if (field.type === 'number') {
      if (typeof value !== 'number' || !Number.isFinite(value)) return invalid(prefix + key, 'sayı olmalı');
      if (field.integer && !Number.isInteger(value)) return invalid(prefix + key, 'tam sayı olmalı');
      if (field.min !== undefined && value < field.min) return invalid(prefix + key, `en az ${field.min} olmalı`);
      if (field.max !== undefined && value > field.max) return invalid(prefix + key, `en fazla ${field.max} olmalı`);
    }
    else if (field.type === 'boolean' && typeof value !== 'boolean') return invalid(prefix + key, 'mantıksal olmalı');
  }
  return { ok: true, params: input };
}

export function validateFeatureParams(id: FeatureCapabilityId, raw: unknown, now = Date.now()): FeatureValidation {
  if (raw == null) raw = {};
  if (!plain(raw)) return invalid('params', 'nesne olmalı');
  const input = { ...raw };
  if (id === 'reminder.create' && input.dueAt !== undefined && input.dueAt !== null) {
    const dueAt = dateMillis(input.dueAt);
    if (dueAt === undefined) return invalid('dueAt', 'geçerli, zaman dilimi içeren ISO-8601 tarih veya zaman damgası gerekli');
    if (dueAt <= now) return invalid('dueAt', 'gelecekte bir tarih gerekli');
    input.dueAt = new Date(dueAt).toISOString();
  }
  if (id === 'observer.create' && input.source === undefined) input.source = 'web';
  const base = objectFields(input, FEATURE_CAPABILITIES[id].params);
  if (!base.ok) return base;
  for (const field of ['text', 'query', 'name', 'content']) if (typeof input[field] === 'string') input[field] = (input[field] as string).trim();
  if (id === 'reminder.create') {
    if (!validTimeZone(String(input.timezone))) return invalid('timezone', 'geçerli IANA zaman dilimi gerekli');
    if (input.deliveryMode !== 'notification' && input.deliveryMode !== 'headphone_voice') return invalid('deliveryMode', 'notification veya headphone_voice olmalı');
    input.dueAt = dateMillis(input.dueAt)!;
  } else if (id === 'research.start') {
    if (String(input.query).trim().length < 3) return invalid('query', 'en az 3 karakter gerekli');
  } else if (id === 'observer.create') {
    if (String(input.query).trim().length < 2) return invalid('query', 'en az 2 karakter gerekli');
    if (input.source !== 'web') return invalid('source', 'yalnız web takibi destekleniyor');
    if (!Number.isSafeInteger(input.intervalMinutes) || Number(input.intervalMinutes) < 30) return invalid('intervalMinutes', 'en az 30 dakika ve tam sayı gerekli');
    const threshold = input.threshold as Record<string, unknown>;
    if (Number(threshold.value) <= 0) return invalid('threshold.value', 'sıfırdan büyük olmalı');
    if (threshold.unit !== '%' && threshold.unit !== '°C') return invalid('threshold.unit', 'yalnız % veya °C destekleniyor');
    if (threshold.direction !== 'both') return invalid('threshold.direction', 'yalnız both destekleniyor');
  } else if (id === 'routine.create') {
    if (String(input.name).trim().length < 2) return invalid('name', 'en az 2 karakter gerekli');
    const trigger = input.trigger as Record<string, unknown>;
    if (trigger.type === 'time') {
      if (trigger.intervalMinutes !== undefined) return invalid('trigger.intervalMinutes', 'saat tetikleyicisinde kullanılamaz');
      if (trigger.time === undefined) return missing('trigger.time');
      if (typeof trigger.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(trigger.time)) return invalid('trigger.time', 'SS:DD biçiminde geçerli saat gerekli');
    } else if (trigger.type === 'interval') {
      if (trigger.time !== undefined) return invalid('trigger.time', 'aralık tetikleyicisinde kullanılamaz');
      if (trigger.intervalMinutes === undefined) return missing('trigger.intervalMinutes');
      if (!Number.isSafeInteger(trigger.intervalMinutes) || Number(trigger.intervalMinutes) < 30) return invalid('trigger.intervalMinutes', 'en az 30 dakika ve tam sayı gerekli');
    } else return invalid('trigger.type', 'time veya interval olmalı');
    if (input.delivery !== 'notification' && input.delivery !== 'headphone_voice') return invalid('delivery', 'notification veya headphone_voice olmalı');
    if (!['notify', 'speak', 'summary', 'research'].includes(String(input.action))) return invalid('action', 'desteklenmeyen rutin eylemi');
    if (input.delivery === 'headphone_voice' && input.action === 'notify') return invalid('action', 'sesli teslim için speak, summary veya research seçilmeli');
    if (input.delivery === 'notification' && input.action === 'speak') return invalid('action', 'bildirim teslimi için speak kullanılamaz');
    if (input.includePersonalContext !== undefined && input.action !== 'summary') return invalid('includePersonalContext', 'yalnız summary eyleminde kullanılabilir');
    if (isWeatherRoutine(`${input.name} ${input.content}`) && input.action !== 'summary') return invalid('action', 'hava/kıyafet rutini için summary gerekli');
    if (isWeatherRoutine(`${input.name} ${input.content}`) && input.includePersonalContext === true) return invalid('includePersonalContext', 'hava rutini kişisel bağlam kullanamaz');
    if (input.action === 'summary' && !isWeatherRoutine(`${input.name} ${input.content}`) && input.includePersonalContext !== true) {
      return missing('includePersonalContext');
    }
  }
  return { ok: true, params: input };
}

export interface FeatureExecutionOptions { runners?: FeatureRunners; now?: number; requestId?: string }

export async function executeFeatureCapability(
  id: FeatureCapabilityId,
  raw: unknown,
  options: FeatureExecutionOptions = {},
): Promise<CapabilityResult> {
  const v = validateFeatureParams(id, raw, options.now);
  if (!v.ok) return { capabilityId: id, status: v.missing ? 'needs_input' : 'failed', message: v.error, ...(v.field ? { field: v.field } : {}) };
  const p = v.params;
  try {
    if (id === 'reminder.create') {
      if (!options.runners?.reminder) return unavailable(id);
      const outcome = await options.runners.reminder(p as unknown as ReminderCreateParams, options.requestId);
      const r = outcome.reminder;
      if (!r.id || r.text !== p.text || r.dueAt !== p.dueAt || r.timezone !== p.timezone || r.deliveryMode !== p.deliveryMode) return failed(id, 'Hatırlatıcı kaydı doğrulanamadı.');
      const source = { id: r.id, label: r.text };
      if (!outcome.notificationScheduled) return { capabilityId: id, status: outcome.notificationReason === 'permission' ? 'needs_permission' : 'partial', message: outcome.notificationReason === 'permission' ? 'Hatırlatıcı kaydedildi; bildirim izni verilmedi. Ayarlar’dan izin ver.' : 'Hatırlatıcı kaydedildi; sistem bildirimi planlanamadı. Bildirim ayarlarını kontrol et.', source, data: outcome };
      if (p.deliveryMode === 'headphone_voice' && outcome.voiceEnabled === false) return { capabilityId: id, status: 'partial', message: 'Hatırlatıcı kaydedildi ve bildirim planlandı; sesli yanıt için Ayarlar’da TTS ve hatırlatıcı sesini aç.', source, data: outcome };
      return { capabilityId: id, status: 'scheduled', message: 'Hatırlatıcı kaydedildi ve sistem bildirimi planlandı.', source, data: outcome };
    }
    if (id === 'research.start') {
      if (!options.runners?.research) return unavailable(id);
      const result = await options.runners.research(p as unknown as ResearchStartParams, options.requestId);
      if (!result.id || result.query !== p.query) return failed(id, 'Araştırma işi doğrulanamadı.');
      if (result.status === 'done') return { capabilityId: id, status: 'completed', message: 'Araştırma tamamlandı.', source: { id: result.id, label: result.query }, ...(result.persistentId ? { jobId: result.persistentId } : {}), data: result };
      if (result.status === 'error') return { capabilityId: id, status: 'failed', message: 'Araştırma tamamlanamadı; sonuç doğrulanmadı.', source: { id: result.id, label: result.query }, ...(result.persistentId ? { jobId: result.persistentId } : {}), data: result };
      return { capabilityId: id, status: result.persistentId ? 'running' : 'partial', message: result.persistentId ? 'Araştırma başlatıldı; sonucu henüz hazır değil.' : 'Araştırma yalnız bu oturumda başlatıldı; kalıcı iş kaydı doğrulanamadı.', source: { id: result.id, label: result.query }, ...(result.persistentId ? { jobId: result.persistentId } : {}), data: result };
    }
    if (id === 'observer.create') {
      if (!options.runners?.observer) return unavailable(id);
      const result = await options.runners.observer(p as unknown as ObserverCreateParams, options.requestId);
      const threshold = p.threshold as ObserverCreateParams['threshold'];
      if (!result.id || result.query !== p.query || result.source !== p.source || result.intervalMinutes !== p.intervalMinutes || result.threshold?.value !== threshold.value || result.threshold?.unit !== threshold.unit || result.threshold?.direction !== threshold.direction) return failed(id, 'Takip kaydı doğrulanamadı.');
      return { capabilityId: id, status: 'scheduled', message: 'Takip kaydedildi; ilk geçerli ölçüm başlangıç değeri olacak.', source: { id: result.id, label: result.query }, data: result };
    }
    if (!options.runners?.routine) return unavailable(id);
    const result = await options.runners.routine(p as unknown as RoutineCreateParams, options.requestId);
    const trigger = p.trigger as RoutineCreateParams['trigger'];
    const action = result.actions?.[0];
    if (!result.id || result.name !== p.name || result.delivery !== p.delivery || result.trigger?.type !== trigger.type ||
      (trigger.type === 'time' ? result.trigger.time !== trigger.time : result.trigger.intervalMinutes !== trigger.intervalMinutes) ||
      result.actions?.length !== 1 || action?.type !== p.action || (p.action === 'research' ? action?.query !== p.content : action?.content !== p.content) ||
      (p.includePersonalContext === true && action?.includePersonalContext !== true)) return failed(id, 'Rutin kaydı doğrulanamadı.');
    return { capabilityId: id, status: 'scheduled', message: 'Rutin kaydedildi; yürütme sonucu henüz yok.', source: { id: result.id, label: result.name }, data: result };
  } catch (error) {
    return failed(id, error instanceof Error ? error.message : String(error));
  }
}

function unavailable(id: FeatureCapabilityId): CapabilityResult { return failed(id, 'Bu yetenek için uygulama çalıştırıcısı bağlı değil.'); }
function failed(id: FeatureCapabilityId, message: string): CapabilityResult { return { capabilityId: id, status: 'failed', message }; }
