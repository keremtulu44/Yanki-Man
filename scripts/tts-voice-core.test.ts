import { validateVoiceId } from '../lib/tts-voice-core';

const checks: Array<[boolean, string]> = [
  [validateVoiceId(['google-tr-1', 'google-en-1'], 'google-tr-1') === 'google-tr-1', 'keeps a currently available selected voice'],
  [validateVoiceId(['google-tr-2'], 'google-tr-1') === undefined, 'rejects a stale ID so the system default can be used'],
  [validateVoiceId([], 'google-tr-1') === undefined, 'uses the Android configured default when enumeration is empty'],
  [validateVoiceId(['google-tr-1'], null) === undefined, 'automatic selection does not force an ID'],
];
let failures = 0;
for (const [ok, label] of checks) {
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok) failures++;
}
console.log(`\n${checks.length - failures} passed, ${failures} failed`);
if (failures) process.exit(1);
