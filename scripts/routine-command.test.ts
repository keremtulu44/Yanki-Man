import assert from 'node:assert/strict';
import { parseRoutineCommand } from '../lib/routine-command';

assert.equal(parseRoutineCommand('Her sabah hava ve ne giyeyim?'), null, 'unspecified time must ask instead of assuming a default');
assert.equal(parseRoutineCommand('Her gün rutin oluştur'), null);
assert.deepEqual(parseRoutineCommand("Her akşam 20:00'da özetle rutin")?.trigger, { type: 'time', time: '20:00' });
assert.equal(parseRoutineCommand('Her 30 dakikada bir rutin kontrolü')?.trigger?.type, 'interval');
assert.equal((parseRoutineCommand('Her 30 dakikada bir rutin kontrolü')?.trigger as any)?.intervalMinutes, 30);
assert.equal(parseRoutineCommand('Her 15 dakikada bir rutin kontrolü'), null, 'sub-30-minute routine interval is not silently accepted');
console.log('✓ routine setup never invents a clock time and rejects intervals under 30 minutes');
