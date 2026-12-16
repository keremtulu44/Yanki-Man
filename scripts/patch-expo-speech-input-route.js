/**
 * Route Expo SpeechRecognizer to an available headset microphone and keep the
 * communication route leased across recognizer restarts in one voice session.
 *
 * The input device is not exposed by SpeechRecognizer itself. We therefore
 * report an Android route as confirmed only when AudioManager reports it (or
 * legacy Bluetooth SCO sends CONNECTED); otherwise the UI says it is pending.
 * This patch is pinned to expo-speech-recognition 1.1.1 and fails closed when
 * the upstream source changes.
 */
const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '../node_modules/expo-speech-recognition');
const pkg = require(path.join(packageRoot, 'package.json'));
if (pkg.version !== '1.1.1') {
  throw new Error(`speech-input route patch expects expo-speech-recognition 1.1.1; found ${pkg.version}. Review before upgrading.`);
}

function replaceExactlyOnce(source, before, after, label) {
  if (source.includes(after)) return source;
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected exactly one ${label} target in expo-speech-recognition source`);
  }
  return source.slice(0, first) + after + source.slice(first + before.length);
}

const serviceFile = path.join(packageRoot, 'android/src/main/java/expo/modules/speechrecognition/ExpoSpeechService.kt');
let source = fs.readFileSync(serviceFile, 'utf8');

source = replaceExactlyOnce(
  source,
  'import android.content.Context\n',
  'import android.content.BroadcastReceiver\nimport android.content.Context\n',
  'route broadcast import'
);
source = replaceExactlyOnce(
  source,
  'import android.content.Intent\n',
  'import android.content.Intent\nimport android.content.IntentFilter\n',
  'route intent-filter import'
);
source = replaceExactlyOnce(
  source,
  'import android.media.AudioFormat\n',
  'import android.media.AudioDeviceInfo\nimport android.media.AudioFormat\nimport android.media.AudioManager\n',
  'audio routing imports'
);
source = replaceExactlyOnce(
  source,
  'import java.util.Locale\n',
  'import java.util.Locale\nimport java.util.concurrent.Executor\n',
  'route executor import'
);

const routeState = `    // SpeechRecognizer has no per-request input selector. Keep the Android
    // communication route stable across each short recognizer teardown/restart.
    private var routedAudioManager: AudioManager? = null
    private var previousAudioMode: Int? = null
    private var previousCommunicationDevice: AudioDeviceInfo? = null
    private var selectedCommunicationDeviceId: Int? = null
    private var startedBluetoothSco = false
    private var scoRouteConnected = false
    private var routedInputSource: String? = null
    private var routedInputName: String? = null
    private var communicationDeviceListener: AudioManager.OnCommunicationDeviceChangedListener? = null
    private var scoStateReceiver: BroadcastReceiver? = null
`;
const previousRouteState = `    // SpeechRecognizer exposes no per-request input-device selector. Android's
    // communication-device route is the supported way to pair headset output
    // with its microphone while recognition is active.
    private var routedAudioManager: AudioManager? = null
    private var previousAudioMode: Int? = null
    private var previousCommunicationDevice: AudioDeviceInfo? = null
    private var selectedCommunicationDeviceId: Int? = null
    private var startedBluetoothSco = false
`;
if (!source.includes(routeState)) {
  const routeStateMarker = '    // SpeechRecognizer has no per-request input selector.';
  const stateStart = source.indexOf(routeStateMarker);
  if (stateStart >= 0) {
    const stateEnd = source.indexOf('    private lateinit var options: SpeechRecognitionOptions', stateStart);
    if (stateEnd < 0) throw new Error('Could not locate end of audio route lease state');
    source = source.slice(0, stateStart) + routeState + '\n' + source.slice(stateEnd);
  } else if (source.includes(previousRouteState)) {
    source = replaceExactlyOnce(source, previousRouteState, routeState, 'audio route lease state');
  } else {
    source = replaceExactlyOnce(
      source,
      `    private val mainHandler = Handler(Looper.getMainLooper())
`,
      `    private val mainHandler = Handler(Looper.getMainLooper())
\n${routeState}`,
      'audio route lease state'
    );
  }
}

source = replaceExactlyOnce(
  source,
  '                val intent = createSpeechIntent(options)\n',
  '                configureHeadsetMicrophoneRoute()\n                val intent = createSpeechIntent(options)\n',
  'route before SpeechRecognizer starts'
);

source = replaceExactlyOnce(
  source,
  `    fun destroy() {
        // Overwrite sendEvent to prevent sending events after destroy
        sendEvent = { _, _ -> }
        teardownAndEnd()
    }`,
  `    fun destroy() {
        // Overwrite sendEvent to prevent sending events after destroy
        sendEvent = { _, _ -> }
        teardownAndEnd(restoreAudioRoute = true)
    }`,
  'restore route when the speech module is destroyed'
);

source = replaceExactlyOnce(
  source,
  '    private fun teardownAndEnd(state: RecognitionState = RecognitionState.INACTIVE) {',
  '    private fun teardownAndEnd(state: RecognitionState = RecognitionState.INACTIVE, restoreAudioRoute: Boolean = false) {',
  'recognizer teardown route lease parameter'
);

if (!source.includes('if (restoreAudioRoute) restoreHeadsetMicrophoneRoute()')) {
  const teardownWithLegacyRelease = '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n            restoreHeadsetMicrophoneRoute()\n        }\n    }';
  if (source.includes(teardownWithLegacyRelease)) {
    source = replaceExactlyOnce(
      source,
      teardownWithLegacyRelease,
      '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n            if (restoreAudioRoute) restoreHeadsetMicrophoneRoute()\n        }\n    }',
      'keep route across recognition teardown'
    );
  } else {
    source = replaceExactlyOnce(
      source,
      '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n        }\n    }',
      '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n            if (restoreAudioRoute) restoreHeadsetMicrophoneRoute()\n        }\n    }',
      'keep route across recognition teardown'
    );
  }
}

const routeHelpers = `    private fun sendAudioInputRoute(source: String, name: String, requested: Boolean, confirmed: Boolean) {
        sendEvent(
            "audioinputroute",
            mapOf(
                "source" to source,
                "name" to name,
                "requested" to requested,
                "selected" to confirmed,
                "confirmed" to confirmed,
            ),
        )
    }

    private fun routeLabel(source: String): String = when (source) {
        "wired" -> "Kablolu kulaklık mikrofonu"
        "usb" -> "USB kulaklık mikrofonu"
        "bluetooth" -> "Bluetooth kulaklık mikrofonu"
        else -> "Kulaklık mikrofonu"
    }

    @Suppress("DEPRECATION")
    private fun routeIsConfirmed(manager: AudioManager): Boolean {
        val selectedId = selectedCommunicationDeviceId ?: return false
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            manager.communicationDevice?.id == selectedId
        } else if (routedInputSource == "bluetooth") {
            scoRouteConnected
        } else {
            // Android 11 and earlier expose available wired/USB inputs but not
            // SpeechRecognizer's actual routed input. Do not claim verification.
            false
        }
    }

    private fun canReuseHeadsetMicrophoneRoute(manager: AudioManager): Boolean {
        if (routedAudioManager !== manager || routedInputSource.isNullOrBlank()) return false
        if (manager.mode != AudioManager.MODE_IN_COMMUNICATION) return false
        val selectedId = selectedCommunicationDeviceId ?: return false
        val devices = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            manager.availableCommunicationDevices
        } else {
            manager.getDevices(AudioManager.GET_DEVICES_INPUTS).toList()
        }
        return devices.any { it.id == selectedId }
    }

    private fun registerCommunicationDeviceListener(manager: AudioManager) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return
        communicationDeviceListener?.let { manager.removeOnCommunicationDeviceChangedListener(it) }
        val listener = object : AudioManager.OnCommunicationDeviceChangedListener {
            override fun onCommunicationDeviceChanged(device: AudioDeviceInfo?) {
                if (routedAudioManager !== manager) return
                val source = routedInputSource ?: return
                val name = routedInputName ?: routeLabel(source)
                val confirmed = device?.id == selectedCommunicationDeviceId
                sendAudioInputRoute(source, name, requested = true, confirmed = confirmed)
                log("Communication route changed: \${device?.productName}, confirmed=\$confirmed")
            }
        }
        manager.addOnCommunicationDeviceChangedListener(Executor { command -> mainHandler.post(command) }, listener)
        communicationDeviceListener = listener
    }

    @Suppress("DEPRECATION")
    private fun registerBluetoothScoReceiver(manager: AudioManager, source: String, name: String) {
        scoStateReceiver?.let { try { reactContext.unregisterReceiver(it) } catch (_: Exception) {} }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context?, intent: Intent?) {
                if (routedAudioManager !== manager || intent?.action != AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED) return
                val state = intent.getIntExtra(AudioManager.EXTRA_SCO_AUDIO_STATE, AudioManager.SCO_AUDIO_STATE_ERROR)
                val confirmed = state == AudioManager.SCO_AUDIO_STATE_CONNECTED
                scoRouteConnected = confirmed
                sendAudioInputRoute(source, name, requested = true, confirmed = confirmed)
                log("Bluetooth SCO state=\$state, confirmed=\$confirmed")
            }
        }
        val filter = IntentFilter(AudioManager.ACTION_SCO_AUDIO_STATE_UPDATED)
        if (Build.VERSION.SDK_INT >= 33) {
            reactContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
        } else {
            @Suppress("DEPRECATION")
            reactContext.registerReceiver(receiver, filter)
        }
        scoStateReceiver = receiver
    }

    private fun configureHeadsetMicrophoneRoute() {
        val manager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        try {
            if (canReuseHeadsetMicrophoneRoute(manager)) {
                val source = routedInputSource ?: "headset"
                val name = routedInputName ?: routeLabel(source)
                val confirmed = routeIsConfirmed(manager)
                sendAudioInputRoute(source, name, requested = true, confirmed = confirmed)
                log("Reusing headset communication route: \$source (\$name), confirmed=\$confirmed")
                return
            }
            // A route is restored only when explicitly released or no longer
            // available, never at the end of every short recognition turn.
            restoreHeadsetMicrophoneRoute()

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val devices = manager.availableCommunicationDevices
                val headset = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_USB_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLE_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
                if (headset == null) {
                    sendAudioInputRoute("phone", "Telefon mikrofonu", requested = false, confirmed = false)
                    log("No external communication headset; system default microphone will be used.")
                    return
                }

                val route = when (headset.type) {
                    AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired"
                    AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
                    AudioDeviceInfo.TYPE_BLE_HEADSET, AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "bluetooth"
                    else -> "headset"
                }
                val name = headset.productName?.toString()?.takeIf { it.isNotBlank() } ?: routeLabel(route)
                routedAudioManager = manager
                previousAudioMode = manager.mode
                previousCommunicationDevice = manager.communicationDevice
                selectedCommunicationDeviceId = headset.id
                routedInputSource = route
                routedInputName = name
                manager.mode = AudioManager.MODE_IN_COMMUNICATION
                registerCommunicationDeviceListener(manager)
                if (!manager.setCommunicationDevice(headset)) {
                    restoreHeadsetMicrophoneRoute()
                    sendAudioInputRoute("phone", "Telefon mikrofonu", requested = false, confirmed = false)
                    log("Could not select headset communication device; system default microphone will be used.")
                    return
                }

                val confirmed = routeIsConfirmed(manager)
                sendAudioInputRoute(route, name, requested = true, confirmed = confirmed)
                log("Headset communication route requested: \$route (\$name), deviceId=\${headset.id}, confirmed=\$confirmed")
                return
            }

            // Android 11 and earlier: wired/USB route automatically in communication
            // mode; Bluetooth SCO connects asynchronously and is confirmed by broadcast.
            val inputs = manager.getDevices(AudioManager.GET_DEVICES_INPUTS)
            val bluetoothMic = inputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
            val wiredMic = inputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET }
            val usbMic = inputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_USB_HEADSET || it.type == AudioDeviceInfo.TYPE_USB_DEVICE }
            val selected = wiredMic ?: usbMic ?: bluetoothMic
            if (selected == null) {
                sendAudioInputRoute("phone", "Telefon mikrofonu", requested = false, confirmed = false)
                log("No external microphone input found; system default microphone will be used.")
                return
            }

            val route = when (selected.type) {
                AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired"
                AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE -> "usb"
                else -> "bluetooth"
            }
            val name = selected.productName?.toString()?.takeIf { it.isNotBlank() } ?: routeLabel(route)
            routedAudioManager = manager
            previousAudioMode = manager.mode
            selectedCommunicationDeviceId = selected.id
            routedInputSource = route
            routedInputName = name
            manager.mode = AudioManager.MODE_IN_COMMUNICATION
            if (route == "bluetooth") {
                registerBluetoothScoReceiver(manager, route, name)
                val scoWasAlreadyActive = manager.isBluetoothScoOn
                scoRouteConnected = scoWasAlreadyActive
                if (!scoWasAlreadyActive) {
                    manager.isBluetoothScoOn = true
                    manager.startBluetoothSco()
                    startedBluetoothSco = true
                }
            }
            val confirmed = routeIsConfirmed(manager)
            sendAudioInputRoute(route, name, requested = true, confirmed = confirmed)
            log("Legacy headset communication route requested: \$route (\$name), confirmed=\$confirmed")
        } catch (error: Exception) {
            restoreHeadsetMicrophoneRoute()
            sendAudioInputRoute("phone", "Telefon mikrofonu", requested = false, confirmed = false)
            log("Headset microphone routing failed; using system default: \${error.message}")
        }
    }

    private fun restoreHeadsetMicrophoneRoute() {
        val manager = routedAudioManager ?: return
        val priorMode = previousAudioMode
        val selectedId = selectedCommunicationDeviceId
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                communicationDeviceListener?.let { manager.removeOnCommunicationDeviceChangedListener(it) }
                communicationDeviceListener = null
                if (selectedId != null && manager.communicationDevice?.id == selectedId) {
                    val prior = previousCommunicationDevice
                    val stillAvailable = prior != null && manager.availableCommunicationDevices.any { it.id == prior.id }
                    if (stillAvailable && prior != null) manager.setCommunicationDevice(prior)
                    else manager.clearCommunicationDevice()
                }
            } else if (startedBluetoothSco) {
                @Suppress("DEPRECATION")
                manager.stopBluetoothSco()
                @Suppress("DEPRECATION")
                manager.isBluetoothScoOn = false
            }
            scoStateReceiver?.let { try { reactContext.unregisterReceiver(it) } catch (_: Exception) {} }
            scoStateReceiver = null
        } catch (error: Exception) {
            log("Could not restore previous communication device: \${error.message}")
        } finally {
            try {
                if (priorMode != null && manager.mode == AudioManager.MODE_IN_COMMUNICATION) manager.mode = priorMode
            } catch (_: Exception) {}
            routedAudioManager = null
            previousAudioMode = null
            previousCommunicationDevice = null
            selectedCommunicationDeviceId = null
            routedInputSource = null
            routedInputName = null
            startedBluetoothSco = false
            scoRouteConnected = false
            communicationDeviceListener = null
            scoStateReceiver = null
        }
    }

    fun releaseAudioInputRoute(onReleased: (() -> Unit)? = null) {
        mainHandler.post {
            try {
                restoreHeadsetMicrophoneRoute()
            } finally {
                onReleased?.invoke()
            }
        }
    }

`;
const routeLifecycleMarker = '    private fun sendAudioInputRoute(source: String, name: String, requested: Boolean, confirmed: Boolean) {';
const previousConfigureMarker = '    private fun configureHeadsetMicrophoneRoute() {';
const routeStart = source.indexOf(routeLifecycleMarker);
const previousRouteStart = source.indexOf(previousConfigureMarker);
const routeEndMarker = '    private fun createSpeechIntent(options: SpeechRecognitionOptions): Intent {';
const routeBlockEnd = source.indexOf(routeEndMarker);
const routeBlockStart = routeStart >= 0 ? routeStart : previousRouteStart >= 0 ? previousRouteStart : routeBlockEnd;
if (routeBlockStart < 0 || routeBlockEnd < 0 || routeBlockEnd < routeBlockStart) {
  throw new Error('Could not locate the headset route lifecycle block in expo-speech-recognition source');
}
source = source.slice(0, routeBlockStart) + routeHelpers + source.slice(routeBlockEnd);

fs.writeFileSync(serviceFile, source);

const moduleFile = path.join(packageRoot, 'android/src/main/java/expo/modules/speechrecognition/ExpoSpeechRecognitionModule.kt');
let moduleSource = fs.readFileSync(moduleFile, 'utf8');
moduleSource = replaceExactlyOnce(
  moduleSource,
  '                "volumechange",\n',
  '                "volumechange",\n                "audioinputroute",\n',
  'audio input route event declaration'
);
moduleSource = replaceExactlyOnce(
  moduleSource,
  `            Function("abort") {
                sendEvent("error", mapOf("error" to "aborted", "message" to "Speech recognition aborted."))
                expoSpeechService.abort()
            }

            AsyncFunction("getSupportedLocales")`,
  `            Function("abort") {
                sendEvent("error", mapOf("error" to "aborted", "message" to "Speech recognition aborted."))
                expoSpeechService.abort()
            }

            AsyncFunction("releaseAudioInputRoute") { promise: Promise ->
                expoSpeechService.releaseAudioInputRoute { promise.resolve(null) }
            }

            AsyncFunction("getSupportedLocales")`,
  'explicit audio route release API'
);
fs.writeFileSync(moduleFile, moduleSource);

console.log('[postinstall] expo-speech-recognition headset route lease, confirmation events and explicit release applied');
