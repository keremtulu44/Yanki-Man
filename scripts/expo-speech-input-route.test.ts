import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

async function main() {
  const patchPath = path.resolve(__dirname, './patch-expo-speech-input-route.js');
  const runPatch = () => spawnSync(process.execPath, [patchPath], { encoding: 'utf8' });
  const first = runPatch();
  assert.equal(first.status, 0, first.stderr || first.stdout);
  const second = runPatch();
  assert.equal(second.status, 0, second.stderr || second.stdout, 'postinstall patch is idempotent');

  const sourcePath = path.resolve(
    __dirname,
    '../node_modules/expo-speech-recognition/android/src/main/java/expo/modules/speechrecognition/ExpoSpeechService.kt'
  );
  const source = await fs.readFile(sourcePath, 'utf8');
  assert.match(source, /AudioManager\.MODE_IN_COMMUNICATION/);
  assert.match(source, /availableCommunicationDevices/);
  assert.match(source, /TYPE_WIRED_HEADSET/);
  assert.match(source, /TYPE_USB_HEADSET/);
  assert.match(source, /TYPE_BLE_HEADSET/);
  assert.match(source, /TYPE_BLUETOOTH_SCO/);
  assert.match(source, /setCommunicationDevice\(headset\)/);
  assert.match(source, /startBluetoothSco\(\)/);
  assert.match(source, /restoreHeadsetMicrophoneRoute\(\)/);
  assert.match(source, /if \(restoreAudioRoute\) restoreHeadsetMicrophoneRoute\(\)/, 'short recognizer teardown retains its route lease');
  assert.doesNotMatch(source, /delayedFileStreamer = null\s+restoreHeadsetMicrophoneRoute\(\)/, 'recognizer end must not toggle SCO for every turn');
  assert.equal((source.match(/private fun sendAudioInputRoute/g) || []).length, 1, 'route helpers must not duplicate after postinstall reruns');
  assert.equal((source.match(/private fun registerBluetoothScoReceiver/g) || []).length, 1);
  assert.equal((source.match(/private fun configureHeadsetMicrophoneRoute/g) || []).length, 1);
  assert.match(source, /private fun canReuseHeadsetMicrophoneRoute/);
  assert.match(source, /registerBluetoothScoReceiver/);
  assert.match(source, /SCO_AUDIO_STATE_CONNECTED/);
  assert.match(source, /"confirmed" to confirmed/);
  assert.match(source, /fun releaseAudioInputRoute/);
  assert.match(source, /sendEvent\(\s*"audioinputroute"/);
  assert.equal((source.match(/private fun restoreHeadsetMicrophoneRoute/g) || []).length, 1);
  assert.ok(source.indexOf('configureHeadsetMicrophoneRoute()\n                val intent') < source.indexOf('speech?.startListening(intent)'), 'route is selected before recognition starts');

  const modulePath = path.resolve(__dirname, '../node_modules/expo-speech-recognition/android/src/main/java/expo/modules/speechrecognition/ExpoSpeechRecognitionModule.kt');
  const module = await fs.readFile(modulePath, 'utf8');
  assert.match(module, /"audioinputroute"/, 'input-route event must be declared with Expo module events');
  assert.match(module, /AsyncFunction\("releaseAudioInputRoute"\)/, 'JS can release the route when its voice session ends');

  const app = await fs.readFile(path.resolve(__dirname, '../app/index.tsx'), 'utf8');
  assert.match(app, /setMode\('starting'\);[\s\S]*?await startListening\(/, 'UI stays in preparing state until native recognition begins');
  assert.match(app, /onStart:\s*\(\)\s*=>\s*\{[\s\S]*?setMode\('listening'\)/, 'listening is shown only after native start');
  assert.match(app, /route\.confirmed/, 'UI distinguishes Android route confirmation from actual recognizer input');
  assert.match(app, /cancelListening\(\{ releaseAudioRoute: false \}\)/, 'internal follow-up restart retains the route lease');
  assert.match(app, /onEnded:[\s\S]*?releaseSpeechAudioRoute\(\)/, 'the final voice-session end releases the route');
  console.log('✓ Headset route is reused across turns, truthful startup state is wired, and session close restores prior routing');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
