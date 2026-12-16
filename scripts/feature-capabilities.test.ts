import assert from 'node:assert/strict';
import { CAPABILITIES, CAPABILITY_ACTIONS, formatCapabilityCatalog, validateCapabilityProposal } from '../lib/capabilities';
import { deviceTimeZone, executeFeatureCapability, featureRequestId, persistentResearchQuery, validateFeatureParams, validTimeZone } from '../lib/feature-capabilities';
import type { FeatureRunners, ObserverCreateParams, ReminderCreateParams, RoutineCreateParams } from '../lib/feature-capabilities';
import type { Reminder, Routine, WatchItem } from '../lib/types';
import { parseActionJson } from '../lib/ai-parse';

const now = Date.parse('2026-12-14T10:00:00Z');
const dueAt = now + 600_000;
const reminderParams: ReminderCreateParams = { text: 'su içmeyi', dueAt, timezone: 'Europe/Istanbul', deliveryMode: 'notification' };
const observerParams: ObserverCreateParams = { query: 'Dolar', source: 'web', intervalMinutes: 30, threshold: { value: 2, unit: '%', direction: 'both' } };
const routineParams: RoutineCreateParams = { name: 'Su', trigger: { type: 'time', time: '08:00' }, delivery: 'notification', content: 'Su iç', action: 'notify' };

function reminder(overrides: Partial<Reminder> = {}): Reminder {
  return { id: 'rem-1', text: reminderParams.text, dueAt, done: false, createdAt: now, timezone: reminderParams.timezone, deliveryMode: 'notification', ...overrides };
}
function watch(overrides: Partial<WatchItem> = {}): WatchItem {
  return { id: 'watch-1', query: 'Dolar', source: 'web', intervalMinutes: 30, threshold: { ...observerParams.threshold, baselineValue: null, baselineUnit: null, lastNotifiedValue: null }, enabled: true, lastCheck: null, lastValue: null, lastChange: null, alertThreshold: '2%', createdAt: now, checkCount: 0, changeCount: 0, ...overrides };
}
function routine(overrides: Partial<Routine> = {}): Routine {
  return { id: 'rt-1', name: 'Su', description: 'Su iç', icon: 'sparkles', trigger: { type: 'time', time: '08:00' }, actions: [{ type: 'notify', content: 'Su iç' }], enabled: true, delivery: 'notification', lastRun: null, nextRun: dueAt, runCount: 0, createdAt: now, ...overrides };
}

async function main() {
  assert.equal(CAPABILITY_ACTIONS.filter((id) => id === 'reminder.create').length, 1);
  assert.equal(CAPABILITIES['reminder.create'].effect, 'write');
  assert.equal(CAPABILITIES['observer.create'].effect, 'background');
  assert.equal(CAPABILITIES['research.start'].effect, 'external');
  assert.match(formatCapabilityCatalog(), /reminder\.create/);
  assert.match(formatCapabilityCatalog(), /routine\.create/);
  assert.match(formatCapabilityCatalog(), /threshold:object!/);
  assert.equal(validTimeZone('Europe/Istanbul'), true);
  assert.equal(validTimeZone('UTC'), true);
  assert.equal(validTimeZone('not/a/timezone'), false);
  assert.equal(validTimeZone(''), false);
  assert.equal(validTimeZone(deviceTimeZone()), true);

  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, dueAt: '2026-12-14T13:10:00+03:00' }, now).ok, true, 'timezone-bearing ISO date is accepted');
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, dueAt: '2026-02-30T10:00:00Z' }, now).ok, false, 'invalid calendar date is rejected');
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, dueAt: '2026-12-14T10:00:00' }, now).ok, false, 'local ISO without timezone is rejected');
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, dueAt: now }, now).ok, false, 'past/equal due date is rejected');
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, timezone: 'invalid' }, now).ok, false);
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, deliveryMode: 'speaker' }, now).ok, false);
  assert.equal(validateFeatureParams('reminder.create', { ...reminderParams, extra: true }, now).ok, false, 'unknown model fields are rejected');
  const missing = validateCapabilityProposal({ action: 'reminder.create', params: { text: 'su' } }, now);
  assert.equal(missing.ok, false);
  if (!missing.ok) assert.equal(missing.missing, true);
  assert.equal(parseActionJson('{"action":"reminder.create","tool":"record.get","params":{}}'), null, 'conflicting action aliases are rejected');
  assert.equal(parseActionJson('{"action":"reminder.create","params":[],"say":"test"}'), null, 'invalid params container is rejected');
  assert.equal(parseActionJson('{"action":"reminder.create","params":{},"extra":true}'), null, 'unknown proposal fields are rejected');
  assert.equal(parseActionJson('{"tool":"reminder.create","arguments":{"text":"su"},"message":"test"}')?.action, 'reminder.create');

  assert.equal(validateFeatureParams('observer.create', { ...observerParams, intervalMinutes: 15 }, now).ok, false);
  assert.equal(validateFeatureParams('observer.create', { ...observerParams, threshold: { value: 2, unit: 'USD', direction: 'both' } }, now).ok, false);
  assert.equal(validateFeatureParams('observer.create', { ...observerParams, threshold: { value: 2, unit: '%', direction: 'up' } }, now).ok, false);
  assert.equal(validateFeatureParams('routine.create', { ...routineParams, delivery: 'headphone_voice' }, now).ok, false, 'headphone delivery cannot silently use a notify action');
  assert.equal(validateFeatureParams('routine.create', { ...routineParams, action: 'speak' }, now).ok, false, 'speak cannot silently use a notification delivery');
  assert.equal(validateFeatureParams('routine.create', { ...routineParams, trigger: { type: 'time', time: '25:00' } }, now).ok, false);
  assert.equal(validateFeatureParams('routine.create', { ...routineParams, trigger: { type: 'interval', intervalMinutes: 15 } }, now).ok, false);
  const privateSummary: RoutineCreateParams = { ...routineParams, name: 'Gün özeti', content: 'Günün özeti', action: 'summary' };
  const missingSummaryConsent = validateFeatureParams('routine.create', privateSummary, now);
  assert.equal(missingSummaryConsent.ok, false, 'personal summary needs explicit consent before scheduling');
  if (!missingSummaryConsent.ok) { assert.equal(missingSummaryConsent.missing, true); assert.equal(missingSummaryConsent.field, 'includePersonalContext'); }
  assert.equal(validateFeatureParams('routine.create', { ...privateSummary, includePersonalContext: true }, now).ok, true);
  assert.equal(validateFeatureParams('routine.create', { ...privateSummary, name: 'Hava', content: 'Hava durumu', includePersonalContext: true }, now).ok, false, 'weather never accepts personal context');
  assert.equal(validateFeatureParams('routine.create', { ...privateSummary, name: 'Hava', content: 'Hava durumu' }, now).ok, true, 'weather summary does not need private-context consent');

  assert.equal(featureRequestId('reminder', '  turn-1  '), 'feature-reminder-turn-1');
  assert.equal(featureRequestId('routine', ''), undefined);
  assert.notEqual(featureRequestId('observer', 'same'), featureRequestId('routine', 'same'));
  assert.equal(persistentResearchQuery('Araştır güneş enerjisi'), null, 'ordinary research stays in chat/web');
  assert.equal(persistentResearchQuery('Araştırma işi başlat: güneş enerjisi'), 'güneş enerjisi');
  assert.equal(persistentResearchQuery('Kalıcı arastirma isi baslat: güneş'), 'güneş');

  let reminderCalls = 0;
  let lastId: string | undefined;
  let scheduled = true;
  let notificationReason: 'permission' | 'schedule-failed' | undefined;
  let voiceEnabled = true;
  let wrongReminder = false;
  const runners: FeatureRunners = {
    reminder: async (params, requestId) => { reminderCalls++; lastId = requestId; return { reminder: reminder(wrongReminder ? { deliveryMode: 'headphone_voice' } : {}), notificationScheduled: scheduled, notificationReason, voiceEnabled }; },
    observer: async () => watch(),
    routine: async () => routine(),
    research: async () => ({ id: 'research-1', persistentId: 'persistent-1', query: 'güneş', status: 'searching' }),
  };
  const successful = await executeFeatureCapability('reminder.create', reminderParams, { now, runners, requestId: 'turn-1' });
  assert.equal(successful.status, 'scheduled');
  assert.deepEqual(successful.source, { id: 'rem-1', label: 'su içmeyi' });
  assert.equal(lastId, 'turn-1', 'stable request ID is forwarded to the real service adapter');
  scheduled = false; notificationReason = 'permission';
  const permission = await executeFeatureCapability('reminder.create', reminderParams, { now, runners });
  assert.equal(permission.status, 'needs_permission');
  assert.match(permission.message, /izin/);
  assert.equal((permission.data as any).reminder.id, 'rem-1', 'partial reminder data remains available after persistence');
  notificationReason = 'schedule-failed';
  const partial = await executeFeatureCapability('reminder.create', reminderParams, { now, runners });
  assert.equal(partial.status, 'partial');
  assert.match(partial.message, /planlanamadı/);
  scheduled = true; wrongReminder = true;
  assert.equal((await executeFeatureCapability('reminder.create', reminderParams, { now, runners })).status, 'failed', 'mismatched persisted delivery cannot claim success');
  wrongReminder = false;
  const callsBeforeInvalid = reminderCalls;
  assert.equal((await executeFeatureCapability('reminder.create', { ...reminderParams, dueAt: now - 1 }, { now, runners })).status, 'failed');
  assert.equal(reminderCalls, callsBeforeInvalid, 'validation failure never invokes a runner');
  assert.equal((await executeFeatureCapability('reminder.create', { text: 'su' }, { now, runners })).status, 'needs_input');
  assert.equal(reminderCalls, callsBeforeInvalid, 'missing input never invokes a runner');
  voiceEnabled = false;
  const voice = await executeFeatureCapability('reminder.create', { ...reminderParams, deliveryMode: 'headphone_voice' }, { now, runners: { ...runners, reminder: async () => ({ reminder: reminder({ deliveryMode: 'headphone_voice' }), notificationScheduled: true, voiceEnabled }) } });
  assert.equal(voice.status, 'partial', 'disabled voice is distinct from denied notification permission');

  assert.equal((await executeFeatureCapability('observer.create', observerParams, { now, runners })).status, 'scheduled');
  assert.equal((await executeFeatureCapability('observer.create', observerParams, { now, runners: { observer: async () => watch({ threshold: { ...observerParams.threshold, unit: '°C', baselineValue: null, baselineUnit: null, lastNotifiedValue: null } }) } })).status, 'failed');
  assert.equal((await executeFeatureCapability('routine.create', routineParams, { now, runners })).status, 'scheduled');
  assert.equal((await executeFeatureCapability('routine.create', routineParams, { now, runners: { routine: async () => routine({ trigger: { type: 'time', time: '09:00' } }) } })).status, 'failed');
  assert.equal((await executeFeatureCapability('routine.create', routineParams, { now, runners: { routine: async () => routine({ actions: [{ type: 'notify', content: 'other' }] }) } })).status, 'failed');
  const research = await executeFeatureCapability('research.start', { query: 'güneş' }, { now, runners });
  assert.equal(research.status, 'running');
  assert.equal(research.jobId, 'persistent-1');
  assert.equal((await executeFeatureCapability('research.start', { query: 'güneş' }, { now, runners: { research: async () => ({ id: 'ram', query: 'güneş', status: 'idle' }) } })).status, 'partial');
  assert.equal((await executeFeatureCapability('research.start', { query: 'güneş' }, { now, runners: { research: async () => ({ id: 'error', query: 'güneş', status: 'error' }) } })).status, 'failed');
  assert.equal((await executeFeatureCapability('research.start', { query: 'güneş' }, { now, runners: { research: async () => { throw new Error('network'); } } })).status, 'failed');
  assert.equal((await executeFeatureCapability('routine.create', routineParams, { now })).status, 'failed', 'missing adapter is not a success');

  console.log('✓ feature capability schemas, execution, source identity, failure classification and stable IDs');
}
main().catch((error) => { console.error(error); process.exitCode = 1; });
