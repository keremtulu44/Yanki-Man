/**
 * expo-speech 13.0.1 shuts down its Android TextToSpeech engine when the
 * Activity is destroyed, but its Kotlin `by lazy` property keeps that dead
 * instance. Rebind lazily after Activity recreation; keep this source patch
 * explicit and fail closed if the dependency source changes.
 */
const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '../node_modules/expo-speech');
const pkg = require(path.join(packageRoot, 'package.json'));
if (pkg.version !== '13.0.1') {
  throw new Error(`expo-speech lifecycle patch expects 13.0.1; found ${pkg.version}. Review before upgrading.`);
}
const file = path.join(packageRoot, 'android/src/main/java/expo/modules/speech/SpeechModule.kt');
let source = fs.readFileSync(file, 'utf8');

function replaceExactlyOnce(before, after, label) {
  if (source.includes(after)) return;
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected exactly one ${label} target in expo-speech SpeechModule.kt`);
  }
  source = source.slice(0, first) + after + source.slice(first + before.length);
}

replaceExactlyOnce(
  `    OnActivityDestroys {\n      textToSpeech.shutdown()\n    }`,
  `    OnActivityDestroys {\n      synchronized(this@SpeechModule) {\n        _textToSpeech?.shutdown()\n        _textToSpeech = null\n        _ttsReady = false\n      }\n    }`,
  'activity destroy handler'
);

replaceExactlyOnce(
  `  private val textToSpeech: TextToSpeech by lazy {`,
  `  private val textToSpeech: TextToSpeech\n    get() = synchronized(this) {\n      _textToSpeech ?: createTextToSpeech()\n    }\n\n  private fun createTextToSpeech(): TextToSpeech {`,
  'lazy TTS declaration'
);

replaceExactlyOnce(
  `  private val textToSpeech: TextToSpeech\n    get() = synchronized(this) {\n      _textToSpeech ?: createTextToSpeech()\n    }\n\n  private fun createTextToSpeech(): TextToSpeech {\n    val newTtsInstance = TextToSpeech(appContext.reactContext) { status: Int ->\n      if (status == TextToSpeech.SUCCESS) {\n        // synchronize because in some cases this runs on another thread and _textToSpeech is null\n        synchronized(this@SpeechModule) {\n          _ttsReady = true\n          _textToSpeech!!.setOnUtteranceProgressListener(object : UtteranceProgressListener() {`,
  `  private val textToSpeech: TextToSpeech\n    get() = synchronized(this) {\n      _textToSpeech ?: createTextToSpeech()\n    }\n\n  private fun createTextToSpeech(): TextToSpeech {\n    var initializingTts: TextToSpeech? = null\n    val newTtsInstance = TextToSpeech(appContext.reactContext) { status: Int ->\n      if (status == TextToSpeech.SUCCESS) {\n        synchronized(this@SpeechModule) {\n          // Ignore a late callback from an engine shut down during Activity recreation.\n          if (initializingTts != null && _textToSpeech !== initializingTts) return@synchronized\n          val currentTts = _textToSpeech ?: return@synchronized\n          _ttsReady = true\n          currentTts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {`,
  'TTS initialization callback'
);

replaceExactlyOnce(
  `          for ((id, text, options) in delayedUtterances) {\n            speakOut(id, text, options)\n          }`,
  `          while (delayedUtterances.isNotEmpty()) {\n            val (id, text, options) = delayedUtterances.remove()\n            speakOut(id, text, options)\n          }`,
  'queued utterance drain'
);

replaceExactlyOnce(
  `    _textToSpeech = newTtsInstance\n    newTtsInstance\n  }`,
  `    initializingTts = newTtsInstance\n    _textToSpeech = newTtsInstance\n    return newTtsInstance\n  }`,
  'TTS engine assignment'
);

fs.writeFileSync(file, source);
console.log('[postinstall] expo-speech Android TTS engine rebind patch applied');
