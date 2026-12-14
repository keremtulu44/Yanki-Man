import type { Routine } from './types';
import { createReminder } from './reminders';
import { createWatchItem } from './observer';
import { createResearchJob } from './research';
import { getReminders, getRoutines, getWatchlist, saveRoutine } from './storage';
import { loadPrefs } from './settings';
import { featureRequestId, FeatureRunners } from './feature-capabilities';
import { nextRoutineOccurrence } from './routine-command';

type InFlight = Map<string, { signature: string; promise: Promise<unknown> }>;
const reminderStarts: InFlight = new Map();
const observerStarts: InFlight = new Map();
const routineStarts: InFlight = new Map();

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => `${key}:${stable(item)}`).join(',')}}`;
  return JSON.stringify(value) ?? 'undefined';
}

function once<T>(map: InFlight, key: string | undefined, params: unknown, operation: () => Promise<T>): Promise<T> {
  if (!key) return operation();
  const signature = stable(params);
  const existing = map.get(key);
  if (existing) return existing.signature === signature ? existing.promise as Promise<T> : Promise.reject(new Error('Aynı istek kimliği farklı parametrelerle kullanıldı.'));
  const promise = operation();
  map.set(key, { signature, promise });
  void promise.finally(() => { if (map.get(key)?.promise === promise) map.delete(key); }).catch(() => {});
  return promise;
}

/** Real mobile adapters. Validation and standardized outcomes live in feature-capabilities. */
export function appFeatureRunners(): FeatureRunners {
  return {
    reminder: (params, requestId) => once(reminderStarts, featureRequestId('reminder', requestId), params, async () => {
      const prefs = await loadPrefs();
      const created = await createReminder(params.text, params.dueAt, {
        id: featureRequestId('reminder', requestId), timezone: params.timezone, deliveryMode: params.deliveryMode,
      });
      const stored = (await getReminders('all', true)).find((r) => r.id === created.id);
      if (!stored) throw new Error('Hatırlatıcı veritabanında doğrulanamadı.');
      return { reminder: stored, notificationScheduled: created.notificationScheduled, notificationReason: created.notificationReason, voiceEnabled: prefs.handsFreeReminderReplies && prefs.tts };
    }),
    observer: (params, requestId) => once(observerStarts, featureRequestId('observer', requestId), params, async () => {
      const threshold = { ...params.threshold, baselineValue: null, baselineUnit: null, lastNotifiedValue: null };
      const item = await createWatchItem(params.query, params.source, params.intervalMinutes, threshold, featureRequestId('observer', requestId));
      const stored = (await getWatchlist(false, true)).find((row) => row.id === item.id);
      if (!stored) throw new Error('Takip veritabanında doğrulanamadı.');
      return stored;
    }),
    routine: (params, requestId) => once(routineStarts, featureRequestId('routine', requestId), params, async () => {
      const now = Date.now();
      const id = featureRequestId('routine', requestId) || `rt-${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const actions: Routine['actions'] = [{ type: params.action, ...(params.action === 'research' ? { query: params.content } : { content: params.content }), ...(params.action === 'summary' && params.includePersonalContext === true ? { includePersonalContext: true } : {}) }];
      if (requestId) {
        const existing = (await getRoutines(false, true)).find((item) => item.id === id);
        if (existing) {
          const same = existing.name === params.name && existing.delivery === params.delivery && existing.trigger.type === params.trigger.type &&
            (params.trigger.type === 'time' ? existing.trigger.time === params.trigger.time : existing.trigger.intervalMinutes === params.trigger.intervalMinutes) && JSON.stringify(existing.actions) === JSON.stringify(actions);
          if (!same) throw new Error('Aynı istek kimliği farklı rutin parametreleriyle kullanıldı.');
          return existing;
        }
      }
      const routine: Routine = {
        id, name: params.name, description: params.content, icon: 'sparkles', trigger: params.trigger, actions, enabled: true, delivery: params.delivery,
        lastRun: null, nextRun: params.trigger.type === 'time' ? nextRoutineOccurrence(params.trigger.time, now) : now + params.trigger.intervalMinutes * 60_000,
        runCount: 0, createdAt: now,
      };
      await saveRoutine(routine, true);
      const stored = (await getRoutines(false, true)).find((item) => item.id === id);
      if (!stored) throw new Error('Rutin veritabanında doğrulanamadı.');
      return stored;
    }),
    research: async (params, requestId) => createResearchJob(params.query, featureRequestId('research', requestId)),
  };
}
