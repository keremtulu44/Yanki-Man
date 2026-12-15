/**
 * Route Expo SpeechRecognizer microphone capture to a connected headset when one
 * exposes a communication input. The patch is pinned to the lockfile version
 * and checked at install time so an upstream source change cannot silently
 * remove the routing behavior.
 */
const fs = require('node:fs');
const path = require('node:path');

const packageRoot = path.resolve(__dirname, '../node_modules/expo-speech-recognition');
const pkg = require(path.join(packageRoot, 'package.json'));
if (pkg.version !== '1.1.1') {
  throw new Error(`speech-input route patch expects expo-speech-recognition 1.1.1; found ${pkg.version}. Review before upgrading.`);
}
const file = path.join(packageRoot, 'android/src/main/java/expo/modules/speechrecognition/ExpoSpeechService.kt');
let source = fs.readFileSync(file, 'utf8');

function replaceExactlyOnce(before, after, label) {
  if (source.includes(after)) return;
  const first = source.indexOf(before);
  if (first < 0 || source.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Expected exactly one ${label} target in ExpoSpeechService.kt`);
  }
  source = source.slice(0, first) + after + source.slice(first + before.length);
}

replaceExactlyOnce(
  'import android.media.AudioFormat\n',
  'import android.media.AudioDeviceInfo\nimport android.media.AudioFormat\nimport android.media.AudioManager\n',
  'audio routing imports'
);

replaceExactlyOnce(
  '    private val mainHandler = Handler(Looper.getMainLooper())\n',
  `    private val mainHandler = Handler(Looper.getMainLooper())

    // SpeechRecognizer exposes no per-request input-device selector. Android's
    // communication-device route is the supported way to pair headset output
    // with its microphone while recognition is active.
    private var routedAudioManager: AudioManager? = null
    private var previousAudioMode: Int? = null
    private var previousCommunicationDevice: AudioDeviceInfo? = null
    private var selectedCommunicationDeviceId: Int? = null
    private var startedBluetoothSco = false
`,
  'audio route state'
);

replaceExactlyOnce(
  '                val intent = createSpeechIntent(options)\n',
  '                configureHeadsetMicrophoneRoute()\n                val intent = createSpeechIntent(options)\n',
  'route before SpeechRecognizer starts'
);

if (!source.includes('            delayedFileStreamer = null\n            restoreHeadsetMicrophoneRoute()')) {
  replaceExactlyOnce(
    '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n        }\n    }\n\n    private fun createSpeechIntent',
    '            delayedFileStreamer?.close()\n            delayedFileStreamer = null\n            restoreHeadsetMicrophoneRoute()\n        }\n    }\n\n    private fun createSpeechIntent',
    'restore route at recognition teardown'
  );
}

replaceExactlyOnce(
  '    private fun createSpeechIntent(options: SpeechRecognitionOptions): Intent {',
  `    private fun configureHeadsetMicrophoneRoute() {
        restoreHeadsetMicrophoneRoute()
        val manager = reactContext.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val devices = manager.availableCommunicationDevices
                val headset = devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_USB_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLE_HEADSET }
                    ?: devices.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
                if (headset == null) {
                    sendEvent("audioinputroute", mapOf("source" to "phone", "name" to "Telefon mikrofonu", "selected" to false))
                    log("No external communication headset; system default microphone will be used.")
                    return
                }

                val priorMode = manager.mode
                val priorDevice = manager.communicationDevice
                routedAudioManager = manager
                previousAudioMode = priorMode
                previousCommunicationDevice = priorDevice
                manager.mode = AudioManager.MODE_IN_COMMUNICATION
                if (!manager.setCommunicationDevice(headset)) {
                    restoreHeadsetMicrophoneRoute()
                    sendEvent("audioinputroute", mapOf("source" to "phone", "name" to "Telefon mikrofonu", "selected" to false))
                    log("Could not select headset communication device; system default microphone will be used.")
                    return
                }

                selectedCommunicationDeviceId = headset.id
                val route = when (headset.type) {
                    AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired"
                    AudioDeviceInfo.TYPE_USB_HEADSET -> "usb"
                    AudioDeviceInfo.TYPE_BLE_HEADSET -> "bluetooth"
                    AudioDeviceInfo.TYPE_BLUETOOTH_SCO -> "bluetooth"
                    else -> "headset"
                }
                val name = headset.productName?.toString()?.takeIf { it.isNotBlank() } ?: routeLabel(route)
                sendEvent("audioinputroute", mapOf("source" to route, "name" to name, "selected" to true))
                log("Headset microphone route selected: \$route (\$name), deviceId=\${headset.id}")
                return
            }

            // Android 11 and earlier: wired/USB headsets route automatically in
            // communication mode; Bluetooth requires the legacy SCO request.
            val inputs = manager.getDevices(AudioManager.GET_DEVICES_INPUTS)
            val bluetoothMic = inputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_BLUETOOTH_SCO }
            val wiredMic = inputs.firstOrNull { it.type == AudioDeviceInfo.TYPE_WIRED_HEADSET }
            val usbMic = inputs.firstOrNull {
                it.type == AudioDeviceInfo.TYPE_USB_HEADSET || it.type == AudioDeviceInfo.TYPE_USB_DEVICE
            }
            val selected = wiredMic ?: usbMic ?: bluetoothMic
            if (selected == null) {
                sendEvent("audioinputroute", mapOf("source" to "phone", "name" to "Telefon mikrofonu", "selected" to false))
                log("No external microphone input found; system default microphone will be used.")
                return
            }

            val priorMode = manager.mode
            routedAudioManager = manager
            previousAudioMode = priorMode
            manager.mode = AudioManager.MODE_IN_COMMUNICATION
            if (bluetoothMic != null && selected === bluetoothMic) {
                @Suppress("DEPRECATION")
                val scoWasAlreadyActive = manager.isBluetoothScoOn
                if (!scoWasAlreadyActive) {
                    @Suppress("DEPRECATION")
                    manager.isBluetoothScoOn = true
                    @Suppress("DEPRECATION")
                    manager.startBluetoothSco()
                    startedBluetoothSco = true
                }
            }
            val route = when (selected.type) {
                AudioDeviceInfo.TYPE_WIRED_HEADSET -> "wired"
                AudioDeviceInfo.TYPE_USB_HEADSET, AudioDeviceInfo.TYPE_USB_DEVICE -> "usb"
                else -> "bluetooth"
            }
            val name = selected.productName?.toString()?.takeIf { it.isNotBlank() } ?: routeLabel(route)
            sendEvent("audioinputroute", mapOf("source" to route, "name" to name, "selected" to true))
            log("Legacy headset microphone route requested: \$route (\$name)")
        } catch (error: Exception) {
            restoreHeadsetMicrophoneRoute()
            sendEvent("audioinputroute", mapOf("source" to "phone", "name" to "Telefon mikrofonu", "selected" to false))
            log("Headset microphone routing failed; using system default: \${error.message}")
        }
    }

    private fun routeLabel(source: String): String = when (source) {
        "wired" -> "Kablolu kulaklık mikrofonu"
        "usb" -> "USB kulaklık mikrofonu"
        "bluetooth" -> "Bluetooth kulaklık mikrofonu"
        else -> "Kulaklık mikrofonu"
    }

    private fun restoreHeadsetMicrophoneRoute() {
        val manager = routedAudioManager ?: return
        val priorMode = previousAudioMode
        val selectedId = selectedCommunicationDeviceId
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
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
            startedBluetoothSco = false
        }
    }

    private fun createSpeechIntent(options: SpeechRecognitionOptions): Intent {`,
  'headset route helpers'
);

fs.writeFileSync(file, source);
console.log('[postinstall] expo-speech-recognition headset microphone routing patch applied');
