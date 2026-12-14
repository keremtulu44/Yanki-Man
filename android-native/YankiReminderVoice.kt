package com.yanki.app

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.util.Log
import androidx.core.content.ContextCompat
import java.util.Locale

/** Opt-in due reminder: AI/local TTS then bounded, sequential general AI turns. */
internal class YankiReminderVoice(context: Context, private val onStatus: (String?) -> Unit, private val privateOutput: () -> Boolean = { true }) {
    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val tts = YankiTtsEngine(app)
    private val ai = YankiReminderAi(app)
    private var recognizer: SpeechRecognizer? = null
    private var active = false
    private var generation = 0
    private var turns = 0
    private var actionTaken = false
    private var text = ""
    private var history = mutableListOf<Pair<String, String>>()
    private var partial = ""
    private var action: ((String) -> Unit)? = null
    private var finished: (() -> Unit)? = null
    private var timeout: Runnable? = null
    private var routeGuard: Runnable? = null

    fun start(reminderText: String, onAction: (String) -> Unit, onFinished: () -> Unit) {
        main.post {
            cancelInternal()
            tts.stop()
            active = true; generation++; turns = 0; actionTaken = false; text = reminderText; history.clear(); partial = ""
            action = onAction; finished = onFinished
            startRouteGuard(token = generation)
            val token = generation
            onStatus("Hatırlatıcı hazırlanıyor")
            ai.initial(reminderText) { answer ->
                if (!active || token != generation) return@initial
                val prompt = answer ?: fallback(reminderText)
                history.add("assistant" to prompt)
                speak(prompt, token) { if (active && token == generation) startRecognition(token) }
            }
        }
    }

    fun cancel() { main.post { cancelInternal(); tts.stop() } }

    private fun speak(prompt: String, token: Int, after: () -> Unit) {
        if (!active || token != generation) return
        if (!privateOutput()) { finish(); return }
        onStatus("Hatırlatıcı okunuyor")
        tts.speak(prompt, "tr-TR", 0.88f, 0.97f, null, null, false) { result ->
            if (!active || token != generation) return@speak
            if (result == "done") after()
            else if (result == "stopped") finish()
            else if (prompt != fallback(text)) {
                // If AI output could not be spoken, still try the saved text once.
                val local = fallback(text)
                tts.speak(local, "tr-TR", 0.88f, 0.97f, null, null, false) { retry ->
                    if (active && token == generation) { if (retry == "done") after() else finish() }
                }
            } else finish()
        }
    }

    private fun startRecognition(token: Int) {
        if (!active || token != generation) return
        if (!privateOutput()) { finish(); return }
        if (turns >= MAX_TURNS || ContextCompat.checkSelfPermission(app, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
            !SpeechRecognizer.isRecognitionAvailable(app)) { finish(); return }
        try {
            recognizer?.destroy(); partial = ""
            val speech = SpeechRecognizer.createSpeechRecognizer(app); recognizer = speech
            speech.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) { if (active && token == generation) onStatus("Mikrofon açık · en fazla 5 sn dinliyor") }
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onError(error: Int) {
                    if (!active || token != generation) return
                    if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                        val captured = partial.trim(); if (captured.isNotBlank()) received(captured, token) else finish()
                    } else finish()
                }
                override fun onResults(results: Bundle?) {
                    val alternatives = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val captured = alternatives?.firstOrNull()?.trim()?.takeIf { it.isNotBlank() } ?: partial.trim()
                    if (captured.isNotBlank()) received(captured, token) else finish()
                }
                override fun onPartialResults(partialResults: Bundle?) {
                    val result = partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()
                    if (active && token == generation && !result.isNullOrBlank()) partial = result
                }
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "tr-TR"); putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "tr-TR")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3); putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1800L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1300L)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, app.packageName)
            }
            speech.startListening(intent)
            timeout?.let(main::removeCallbacks)
            timeout = Runnable { if (active && token == generation) { val captured = partial.trim(); if (captured.isNotBlank()) received(captured, token) else finish() } }.also { main.postDelayed(it, LISTEN_WINDOW_MS) }
        } catch (error: Exception) { Log.w(TAG, "Hatırlatıcı tanıma başlatılamadı", error); finish() }
    }

    private fun received(transcript: String, token: Int) {
        if (!active || token != generation) return
        timeout?.let(main::removeCallbacks); timeout = null
        runCatching { recognizer?.cancel() }; runCatching { recognizer?.destroy() }; recognizer = null
        val normalized = normalize(transcript)
        val snooze = isSnoozeReply(normalized)
        val done = isDoneReply(normalized)
        if (snooze) { action?.invoke(transcript); finish(); return }
        if (done && !actionTaken) { actionTaken = true; action?.invoke(transcript) }
        if (done) {
            history.add("user" to transcript)
            val reply = "Tamam. Başka bir şey ister misin?"; history.add("assistant" to reply)
            turns++; speak(reply, token) { if (active && token == generation) startRecognition(token) }; return
        }
        history.add("user" to transcript)
        turns++
        onStatus("Yanıt hazırlanıyor")
        ai.conversation(text, history) { answer ->
            if (!active || token != generation) return@conversation
            val reply = answer ?: "Şu an bağlantı kuramadım. İstersen uygulamayı açıp devam edebilirsin."
            history.add("assistant" to reply)
            speak(reply, token) { if (active && token == generation) { if (answer == null) finish() else startRecognition(token) } }
        }
    }

    private fun normalize(text: String): String = java.text.Normalizer.normalize(text.lowercase(Locale("tr", "TR")), java.text.Normalizer.Form.NFD)
        .replace("\\p{Mn}+".toRegex(), "").replace("ı", "i").replace(Regex("[^a-z0-9 ]"), " ").replace(Regex("\\s+"), " ").trim()

    private fun fallback(text: String): String = if (Regex("ila[çc]|hap|doz", RegexOption.IGNORE_CASE).containsMatchIn(text))
        "Hatırlatma: $text. İlacını aldın mı? Aldıysan aldım de; on dakika sonra tekrar hatırlatmam için ertele de."
    else "Hatırlatma: $text. Tamamladıysan evet de; on dakika sonra tekrar hatırlatmam için ertele de."

    private fun startRouteGuard(token: Int) {
        routeGuard?.let(main::removeCallbacks)
        val guard = object : Runnable {
            override fun run() {
                if (!active || token != generation) return
                if (!privateOutput()) { tts.stop(); finish(); return }
                main.postDelayed(this, 500L)
            }
        }
        routeGuard = guard
        main.postDelayed(guard, 500L)
    }

    private fun finish() {
        if (!active) return
        active = false; generation++
        routeGuard?.let(main::removeCallbacks); routeGuard = null
        timeout?.let(main::removeCallbacks); timeout = null
        runCatching { recognizer?.cancel() }; runCatching { recognizer?.destroy() }; recognizer = null
        onStatus(null)
        val callback = finished; finished = null; action = null; callback?.invoke()
    }

    private fun cancelInternal() {
        if (active) { active = false; generation++; routeGuard?.let(main::removeCallbacks); routeGuard = null; timeout?.let(main::removeCallbacks); timeout = null
            runCatching { recognizer?.cancel() }; runCatching { recognizer?.destroy() }; recognizer = null; onStatus(null) }
        finished = null; action = null
    }

    companion object {
        private const val TAG = "YankiReminderVoice"; private const val LISTEN_WINDOW_MS = 5000L; private const val MAX_TURNS = 8
        fun isSnoozeReply(reply: String): Boolean =
            Regex("\\b(ertele|tekrar hatirlat|bir daha hatirlat|bir daha hatirlatir misin)\\b").containsMatchIn(reply) ||
            reply in listOf("sonra", "daha sonra", "birazdan", "bir daha") ||
            Regex("^(?:\\d+|bir|iki|uc|bes|on|yirmi|otuz)\\s*(?:dakika|dk)\\s+(?:daha\\s+)?sonra(?:\\s+hatirlat)?$").containsMatchIn(reply)
        fun isDoneReply(reply: String): Boolean =
            reply.split(" ").size <= 4 && Regex("\\b(aldim|alindi|yaptim|tamamladim|bitti|evet|tamam|oldu)\\b").containsMatchIn(reply) &&
                !Regex("\\b(neden|nasil|ne|kim|nerede|hangi|mi|musun|misin)\\b").containsMatchIn(reply)
    }
}
