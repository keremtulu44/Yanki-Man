import { getLocalTtsFallbackSettings, isNetworkVoice, voiceNetworkStatus, validateVoiceId } from '../lib/tts-voice-core';

const checks: Array<[boolean, string]> = [
  [voiceNetworkStatus('x-local', '', true) === 'network', 'native network flag overrides misleading name'],
  [voiceNetworkStatus('x-network', '', false) === 'local', 'native local flag overrides misleading name'],
  [voiceNetworkStatus('voice-1', 'Türkçe') === 'unknown', 'unknown metadata is not claimed offline'],
  [!isNetworkVoice('tr-tr-x-abc-local', 'Türkçe'), 'Google local suffix is not mistaken for an online voice'],
  [isNetworkVoice('tr-tr-x-abc-network', 'Türkçe'), 'Google network suffix is recognized'],
  [validateVoiceId(['google-tr-1', 'google-en-1'], 'google-tr-1') === 'google-tr-1', 'keeps a currently available selected voice'],
  [validateVoiceId(['google-tr-2'], 'google-tr-1') === undefined, 'rejects a stale ID so the system default can be used'],
  [validateVoiceId([], 'google-tr-1') === undefined, 'uses the Android configured default when enumeration is empty'],
  [validateVoiceId(['google-tr-1'], null) === undefined, 'automatic selection does not force an ID'],
  [getLocalTtsFallbackSettings({ language: 'tr-TR', pitch: 0.88, rate: 0.97, voice: 'google-tr-1' })[0].voice === undefined, 'failed explicit ID retries with Android-selected Turkish voice'],
  [getLocalTtsFallbackSettings({ language: 'tr-TR', pitch: 0.88, rate: 0.97, voice: 'google-tr-1' })[1].language === undefined, 'last resort uses Android engine locale and playback defaults'],
];
let failures = 0;
for (const [ok, label] of checks) {
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok) failures++;
}
console.log(`\n${checks.length - failures} passed, ${failures} failed`);
if (failures) process.exit(1);
