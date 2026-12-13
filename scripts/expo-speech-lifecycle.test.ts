import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';

async function main() {
  const source = await fs.readFile(
    path.resolve(__dirname, '../node_modules/expo-speech/android/src/main/java/expo/modules/speech/SpeechModule.kt'),
    'utf8'
  );
  assert.match(source, /OnActivityDestroys\s*\{[\s\S]*?_textToSpeech\?\.shutdown\(\)[\s\S]*?_textToSpeech = null[\s\S]*?_ttsReady = false/);
  assert.match(source, /private val textToSpeech: TextToSpeech\s+get\(\) = synchronized\(this\)\s*\{\s*_textToSpeech \?: createTextToSpeech\(\)/);
  assert.match(source, /late callback from an engine shut down during Activity recreation/);
  assert.match(source, /while \(delayedUtterances\.isNotEmpty\(\)\)[\s\S]*?delayedUtterances\.remove\(\)/);
  assert.doesNotMatch(source, /private val textToSpeech: TextToSpeech by lazy/);
  assert.match(source, /Locale\.forLanguageTag\(it\.replace/);
  assert.match(source, /AsyncFunction<Unit>\("stop"\)[\s\S]*?delayedUtterances\.remove\(\)[\s\S]*?speakingStoppedEvent/);
  assert.match(source, /requiresNetwork = it\.isNetworkConnectionRequired/);
  const voice = await fs.readFile(path.resolve(__dirname, '../node_modules/expo-speech/android/src/main/java/expo/modules/speech/VoiceRecord.kt'), 'utf8');
  assert.match(voice, /@Field val requiresNetwork: Boolean/);
  console.log('✓ expo-speech Android engine is recreated after Activity destruction');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
