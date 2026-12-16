/**
 * Typed AI capability catalog. The model may propose an entry, but schemas,
 * execution, approval, and verification remain owned by the app action layer.
 */
import { ACTIONS, ActionContext, ActionDef, RunActionResult, SideEffect, runAction, validateParams } from './actions';
import { JobSource } from './jobs';
import { FEATURE_CAPABILITIES, FEATURE_CAPABILITY_IDS, FeatureCapabilityId, FeatureParamDef, FeatureRunners, executeFeatureCapability, isFeatureCapability, validateFeatureParams } from './feature-capabilities';

export type CapabilityEffect = 'read' | 'write' | 'background' | 'external';
export type CapabilityStatus =
  | 'completed'
  | 'scheduled'
  | 'needs_input'
  | 'needs_permission'
  | 'not_found'
  | 'partial'
  | 'failed'
  | 'running'
  /** Extra state required to preserve the app's explicit approval boundary. */
  | 'needs_approval';

export interface CapabilityResult {
  capabilityId: string;
  status: CapabilityStatus;
  message: string;
  source?: { id: string; label?: string; version?: number };
  jobId?: string;
  detail?: string;
  field?: string;
  data?: unknown;
}

export interface CapabilityRunOptions {
  source: JobSource;
  approvedJobId?: string;
  explicitNoteWrite?: boolean;
  requestId?: string;
  features?: FeatureRunners;
  now?: number;
}

export interface CapabilityDefinition {
  id: string;
  actionId: string;
  title: string;
  examples: readonly string[];
  effect: CapabilityEffect;
  requires: readonly ('db' | 'network' | 'notificationPermission' | 'exactAlarm' | 'microphone' | 'tts')[];
  params: Record<string, FeatureParamDef>;
  resultSchema: { statuses: readonly CapabilityStatus[]; includesSourceIdentity: boolean };
  run: (ctx: ActionContext, params: Record<string, unknown>, options: CapabilityRunOptions) => Promise<RunActionResult | CapabilityResult>;
}

const ALLOWED_ACTION_IDS = [
  'record.list', 'record.get', 'record.create', 'record.previewUpdate',
  'record.applyUpdate', 'record.restore', 'record.softDelete', 'record.restoreDeleted',
  'task.setStatus',
  'job.status', 'backlog.list', 'backlog.add', 'backlog.get',
] as const;

export const RECORD_CAPABILITY_ACTIONS = ALLOWED_ACTION_IDS;
export const CAPABILITY_ACTIONS = [...ALLOWED_ACTION_IDS, ...FEATURE_CAPABILITY_IDS] as const;
export type RecordCapabilityActionId = (typeof RECORD_CAPABILITY_ACTIONS)[number];
export type CapabilityActionId = (typeof CAPABILITY_ACTIONS)[number];
export type { FeatureCapabilityId } from './feature-capabilities';

const RESULT_STATUSES: readonly CapabilityStatus[] = [
  'completed', 'scheduled', 'needs_input', 'needs_permission', 'not_found', 'partial', 'failed', 'running', 'needs_approval',
];

const EXAMPLES: Record<RecordCapabilityActionId, readonly string[]> = {
  'record.list': ['Notlarımı göster', 'Açık görevlerimi göster', 'Süt notunu bul'],
  'record.get': ['İşler notumu oku', 'Seçtiğim notun tamamını aç'],
  'record.create': ['Şunu yeni nota ekle: ...', 'Yeni görev oluştur: ...'],
  'task.setStatus': ['Alışveriş görevini tamamlandı olarak işaretle', 'Alışveriş görevini yeniden aç'],
  'record.previewUpdate': ['Notumu güncellemeden önce önizle'],
  'record.applyUpdate': ['Alışveriş notuna süt ekle'],
  'record.restore': ['Notun önceki sürümünü geri al'],
  'record.softDelete': ['Alışveriş notunu sil'],
  'record.restoreDeleted': ['Silinen alışveriş notunu geri getir'],
  'job.status': ['Bekleyen işlerim ne durumda?'],
  'backlog.list': ['Geliştirme listesini göster'],
  'backlog.add': ['Bunu geliştirme listesine ekle'],
  'backlog.get': ['Şu geliştirme maddesinin durumunu göster'],
};

function effectFor(sideEffect: SideEffect): CapabilityEffect {
  if (sideEffect === 'write') return 'write';
  if (sideEffect === 'external_irreversible') return 'external';
  return 'read';
}

const RECORD_CAPABILITIES = Object.fromEntries(ALLOWED_ACTION_IDS.map((id) => {
  const action = ACTIONS[id];
  return [id, {
    id, actionId: id, title: action.title, examples: EXAMPLES[id], effect: effectFor(action.sideEffect),
    requires: ['db'] as const, params: action.params,
    resultSchema: { statuses: RESULT_STATUSES, includesSourceIdentity: true },
    run: (ctx: ActionContext, params: Record<string, unknown>, options: CapabilityRunOptions) =>
      runAction(ctx, { actionId: id, params, ...options }),
  } satisfies CapabilityDefinition];
})) as unknown as Record<RecordCapabilityActionId, CapabilityDefinition>;

export const CAPABILITIES: Readonly<Record<CapabilityActionId, CapabilityDefinition>> = {
  ...RECORD_CAPABILITIES,
  ...Object.fromEntries(FEATURE_CAPABILITY_IDS.map((id) => [id, {
    ...FEATURE_CAPABILITIES[id],
    run: (_ctx: ActionContext, params: Record<string, unknown>, options: CapabilityRunOptions) =>
      executeFeatureCapability(id, params, { runners: options.features, requestId: options.requestId, now: options.now }),
  } satisfies CapabilityDefinition])),
} as Record<CapabilityActionId, CapabilityDefinition>;

function formatParams(params: Record<string, FeatureParamDef>): string {
  return Object.entries(params).map(([name, schema]) => `${name}:${schema.type}${schema.required ? '!' : ''}${schema.fields ? `{${formatParams(schema.fields)}}` : ''}`).join(', ');
}

export function formatCapabilityCatalog(): string {
  return CAPABILITY_ACTIONS.map((id) => {
    const capability = CAPABILITIES[id];
    return `- ${id} — ${capability.title}; effect=${capability.effect}; requires=${capability.requires.join(',')}; params=${formatParams(capability.params) || 'none'}; examples=${capability.examples.join(' | ')}`;
  }).join('\n');
}

/** Strict model boundary: only an allowlisted action and declared params pass. */
export function validateCapabilityProposal(raw: unknown, now = Date.now()):
  | { ok: true; actionId: CapabilityActionId; params: Record<string, unknown> }
  | { ok: false; error: string; field?: string; missing?: boolean } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'öneri nesne olmalı' };
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!['action', 'params', 'say'].includes(key)) return { ok: false, error: `bilinmeyen öneri alanı: ${key}` };
  }
  if (typeof input.action !== 'string' || !(CAPABILITY_ACTIONS as readonly string[]).includes(input.action)) {
    return { ok: false, error: 'bilinmeyen yetenek' };
  }
  const actionId = input.action as CapabilityActionId;
  if (isFeatureCapability(actionId)) {
    const v = validateFeatureParams(actionId, input.params, now);
    return v.ok ? { ok: true, actionId, params: v.params } : v;
  }
  const validation = validateParams(ACTIONS[actionId], input.params);
  if (!validation.ok) return { ok: false, error: validation.error };
  return { ok: true, actionId, params: validation.params as Record<string, unknown> };
}

export function executeCapability(ctx: ActionContext, actionId: RecordCapabilityActionId, rawParams: unknown, options: CapabilityRunOptions): Promise<RunActionResult>;
export function executeCapability(ctx: ActionContext, actionId: FeatureCapabilityId, rawParams: unknown, options: CapabilityRunOptions): Promise<CapabilityResult>;
export function executeCapability(ctx: ActionContext, actionId: string, rawParams: unknown, options: CapabilityRunOptions): Promise<RunActionResult | CapabilityResult>;
export async function executeCapability(
  ctx: ActionContext,
  actionId: string,
  rawParams: unknown,
  options: CapabilityRunOptions
): Promise<RunActionResult | CapabilityResult> {
  if (isFeatureCapability(actionId)) return executeFeatureCapability(actionId, rawParams, { runners: options.features, requestId: options.requestId, now: options.now });
  if (!(ALLOWED_ACTION_IDS as readonly string[]).includes(actionId)) return { ok: false, reason: `bilinmeyen yetenek: ${actionId}` };
  const checked = validateParams(ACTIONS[actionId], rawParams);
  if (!checked.ok) return { ok: false, reason: checked.error };
  return runAction(ctx, { actionId, params: checked.params, ...options });
}

export function capabilityResultFromAction(actionId: string, result: RunActionResult): CapabilityResult {
  let status: CapabilityStatus;
  const action = ACTIONS[actionId];
  const writeVerified = action?.sideEffect !== 'write' || result.verify?.ok === true;
  if (result.needsApproval) status = 'needs_approval';
  else if (result.job && ['running', 'verifying'].includes(result.job.state)) status = 'running';
  else if (result.ok && writeVerified) status = 'completed';
  else if (result.ok && !writeVerified) status = 'failed';
  else if (result.reason?.includes('not_found')) status = 'not_found';
  else if (result.reason?.includes('permission')) status = 'needs_permission';
  else status = 'failed';

  const outcome = result.outcome;
  return {
    capabilityId: actionId,
    status,
    message: result.reason ?? outcome?.detail ?? result.preview?.summary ?? (status === 'completed' ? 'İşlem doğrulandı.' : 'İşlem tamamlanmadı.'),
    ...(outcome?.recordId ? {
      source: {
        id: outcome.recordId,
        ...(outcome.detail ? { label: outcome.detail } : {}),
        ...(outcome.newVersion !== undefined ? { version: outcome.newVersion } : {}),
      },
    } : {}),
    ...(result.job ? { jobId: result.job.id } : {}),
    ...(result.verify ? { detail: result.verify.detail } : {}),
  };
}
