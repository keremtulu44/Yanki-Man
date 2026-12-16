import assert from 'node:assert/strict';
import {
  CAPABILITIES,
  CAPABILITY_ACTIONS,
  capabilityResultFromAction,
  executeCapability,
  formatCapabilityCatalog,
  validateCapabilityProposal,
} from '../lib/capabilities';

assert.equal(new Set(CAPABILITY_ACTIONS).size, CAPABILITY_ACTIONS.length, 'capability IDs unique');
for (const id of CAPABILITY_ACTIONS) {
  const item = CAPABILITIES[id];
  assert.equal(item.id, id);
  assert.equal(item.actionId, id);
  assert.ok(item.examples.length > 0, `${id} examples`);
  assert.ok(item.requires.includes('db'), `${id} declares DB requirement`);
  assert.equal(typeof item.run, 'function', `${id} has an app-owned runner`);
  assert.ok(item.resultSchema.statuses.includes('failed'), `${id} declares a result schema`);
}
const catalog = formatCapabilityCatalog();
assert.match(catalog, /effect=read/);
assert.match(catalog, /effect=write/);
assert.match(catalog, /examples=/);

const valid = validateCapabilityProposal({
  action: 'record.get',
  params: { recordId: 'note-123' },
  say: 'Notu açıyorum.',
});
assert.equal(valid.ok, true);
if (valid.ok) assert.deepEqual(valid.params, { recordId: 'note-123' });
assert.equal(validateCapabilityProposal({ action: 'record.get', params: { recordId: 'n1', shell: 'rm' } }).ok, false);
assert.equal(validateCapabilityProposal({ action: 'record.get', params: {} }).ok, false);
assert.equal(validateCapabilityProposal({ action: 'shell.exec', params: {} }).ok, false);
assert.equal(validateCapabilityProposal({ action: 'record.get', params: { recordId: 'n1' }, approval: 'none' }).ok, false);
assert.equal(validateCapabilityProposal({ action: 'task.setStatus', params: { recordId: 'task-1', expectedVersion: 2, status: 'done' } }).ok, true);
assert.equal(validateCapabilityProposal({ action: 'task.setStatus', params: { recordId: 'task-1', expectedVersion: 2, status: 'unknown' } }).ok, false);

const approval = capabilityResultFromAction('record.create', {
  ok: false,
  needsApproval: true,
  preview: { summary: 'Yeni not', recordId: 'new', expectedVersion: 0 },
  job: { id: 'job-1' } as any,
});
assert.equal(approval.status, 'needs_approval');
assert.equal(approval.jobId, 'job-1');
const unverifiedWrite = capabilityResultFromAction('record.create', {
  ok: true,
  outcome: { ok: true, recordId: 'note-123' },
});
assert.equal(unverifiedWrite.status, 'failed', 'unverified writes must never be reported as completed');
const completed = capabilityResultFromAction('record.get', {
  ok: true,
  outcome: { ok: true, recordId: 'note-123', newVersion: 4, detail: 'Alışveriş · v4' },
  verify: { ok: true, detail: 'Kayıt DB’den doğrulandı.' },
});
assert.equal(completed.status, 'completed');
assert.deepEqual(completed.source, { id: 'note-123', label: 'Alışveriş · v4', version: 4 });
assert.equal(completed.detail, 'Kayıt DB’den doğrulandı.');

console.log('✓ typed capability catalog: schemas, effects, requirements, strict proposals, standard results and source identity');
