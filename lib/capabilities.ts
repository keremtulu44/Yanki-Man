/**
 * Typed AI capability catalog. The model may propose an entry, but schemas,
 * execution, approval, and verification remain owned by the app action layer.
 */
import { ACTIONS, ActionContext, ActionDef, RunActionResult, SideEffect, runAction, validateParams } from './actions';
import { JobSource } from './jobs';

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
}

export interface CapabilityRunOptions {
  source: JobSource;
  approvedJobId?: string;
  explicitNoteWrite?: boolean;
  requestId?: string;
}

export interface CapabilityDefinition {
  id: string;
  actionId: string;
  title: string;
  examples: readonly string[];
  effect: CapabilityEffect;
  requires: readonly ('db' | 'network' | 'notificationPermission' | 'exactAlarm' | 'microphone' | 'tts')[];
  params: ActionDef['params'];
  resultSchema: { statuses: readonly CapabilityStatus[]; includesSourceIdentity: boolean };
  run: (ctx: ActionContext, params: Record<string, unknown>, options: CapabilityRunOptions) => Promise<RunActionResult>;
}

const ALLOWED_ACTION_IDS = [
  'record.list', 'record.get', 'record.create', 'record.previewUpdate',
  'record.applyUpdate', 'record.restore', 'record.softDelete', 'record.restoreDeleted',
  'job.status', 'backlog.list', 'backlog.add', 'backlog.get',
] as const;

export const CAPABILITY_ACTIONS = ALLOWED_ACTION_IDS;
export type CapabilityActionId = (typeof CAPABILITY_ACTIONS)[number];

const RESULT_STATUSES: readonly CapabilityStatus[] = [
  'completed', 'scheduled', 'needs_input', 'needs_permission', 'not_found', 'partial', 'failed', 'running', 'needs_approval',
];

const EXAMPLES: Record<CapabilityActionId, readonly string[]> = {
  'record.list': ['Notlarımı göster', 'Süt notunu bul'],
  'record.get': ['İşler notumu oku', 'Seçtiğim notun tamamını aç'],
  'record.create': ['Şunu yeni nota ekle: ...'],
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

export const CAPABILITIES: Readonly<Record<CapabilityActionId, CapabilityDefinition>> =
  Object.fromEntries(ALLOWED_ACTION_IDS.map((id) => {
    const action = ACTIONS[id];
    return [id, {
      id,
      actionId: id,
      title: action.title,
      examples: EXAMPLES[id],
      effect: effectFor(action.sideEffect),
      requires: ['db'] as const,
      params: action.params,
      resultSchema: { statuses: RESULT_STATUSES, includesSourceIdentity: true },
      run: (ctx: ActionContext, params: Record<string, unknown>, options: CapabilityRunOptions) =>
        runAction(ctx, { actionId: id, params, ...options }),
    } satisfies CapabilityDefinition];
  })) as unknown as Record<CapabilityActionId, CapabilityDefinition>;

export function formatCapabilityCatalog(): string {
  return ALLOWED_ACTION_IDS.map((id) => {
    const capability = CAPABILITIES[id];
    const fields = Object.entries(capability.params)
      .map(([name, schema]) => `${name}:${schema.type}${schema.required ? '!' : ''}`)
      .join(', ');
    return `- ${id} — ${capability.title}; effect=${capability.effect}; requires=${capability.requires.join(',')}; params=${fields || 'none'}; examples=${capability.examples.join(' | ')}`;
  }).join('\n');
}

/** Strict model boundary: only an allowlisted action and declared params pass. */
export function validateCapabilityProposal(raw: unknown):
  | { ok: true; actionId: CapabilityActionId; params: Record<string, unknown> }
  | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'öneri nesne olmalı' };
  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!['action', 'params', 'say'].includes(key)) return { ok: false, error: `bilinmeyen öneri alanı: ${key}` };
  }
  if (typeof input.action !== 'string' || !ALLOWED_ACTION_IDS.includes(input.action as CapabilityActionId)) {
    return { ok: false, error: 'bilinmeyen yetenek' };
  }
  const actionId = input.action as CapabilityActionId;
  const action = ACTIONS[actionId];
  const validation = validateParams(action, input.params);
  if (!validation.ok) return { ok: false, error: validation.error };
  return { ok: true, actionId, params: validation.params as Record<string, unknown> };
}

export async function executeCapability(
  ctx: ActionContext,
  actionId: string,
  rawParams: unknown,
  options: CapabilityRunOptions
): Promise<RunActionResult> {
  if (!ALLOWED_ACTION_IDS.includes(actionId as CapabilityActionId)) {
    return { ok: false, reason: `bilinmeyen yetenek: ${actionId}` };
  }
  const capability = CAPABILITIES[actionId as CapabilityActionId];
  const checked = validateParams(ACTIONS[capability.actionId], rawParams);
  if (!checked.ok) return { ok: false, reason: checked.error };
  return capability.run(ctx, checked.params as Record<string, unknown>, options);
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
