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
  assert.match(source, /sendEvent\("audioinputroute"/);
  assert.equal((source.match(/private fun configureHeadsetMicrophoneRoute/g) || []).length, 1);
  assert.equal((source.match(/private fun restoreHeadsetMicrophoneRoute/g) || []).length, 1);
  assert.ok(source.indexOf('configureHeadsetMicrophoneRoute()\n                val intent') < source.indexOf('speech?.startListening(intent)'), 'route is selected before recognition starts');
  console.log('✓ SpeechRecognizer requests wired, USB, BLE/SCO headset routes and restores prior audio routing');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
