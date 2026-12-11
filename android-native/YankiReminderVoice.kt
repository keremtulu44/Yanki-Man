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
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.media.AudioAttributes
import android.util.Log
import androidx.core.content.ContextCompat
import java.util.Locale
import java.util.UUID

/**
 * One-shot native reminder voice turn used only after explicit user opt-in.
 * The owning service is already a visible microphone foreground service; this
 * helper speaks, then opens SpeechRecognizer for a short bounded window.
 */
internal class YankiReminderVoice(
    context: Context,
    private val onStatus: (String?) -> Unit,
) {
    companion object {
        private const val TAG = "YankiReminderVoice"
        private const val LISTEN_WINDOW_MS = 5_500L
    }

    private val appContext = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private var tts: TextToSpeech? = null
    private var recognizer: SpeechRecognizer? = null
    private var active = false
    private var finished: ((String?) -> Unit)? = null
    private var timeout: Runnable? = null

    fun start(prompt: String, onFinished: (String?) -> Unit) {
        main.post {
            cancelInternal(notify = false)
            active = true
            finished = onFinished
            onStatus("Hatırlatıcı okunuyor")
            if (tts == null) {
                tts = TextToSpeech(appContext) { status ->
                    main.post {
                        if (!active) return@post
                        if (status != TextToSpeech.SUCCESS) {
                            finish(null)
                            return@post
                        }
                        configureAndSpeak(prompt)
                    }
                }
            } else {
                configureAndSpeak(prompt)
            }
        }
    }

    fun cancel() {
        main.post { cancelInternal(notify = false) }
    }

    private fun configureAndSpeak(prompt: String) {
        val engine = tts ?: run { finish(null); return }
        try {
            engine.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build(),
            )
            val languageStatus = engine.setLanguage(Locale.forLanguageTag("tr-TR"))
            if (languageStatus == TextToSpeech.LANG_MISSING_DATA || languageStatus == TextToSpeech.LANG_NOT_SUPPORTED) {
                Log.w(TAG, "Türkçe TTS motoru bu cihazda kullanılamıyor: $languageStatus")
                finish(null)
                return
            }
            engine.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                override fun onStart(utteranceId: String?) = Unit
                override fun onDone(utteranceId: String?) {
                    main.post { if (active) startRecognition() }
                }
                @Deprecated("Deprecated in Java")
                override fun onError(utteranceId: String?) {
                    main.post { if (active) finish(null) }
                }
                override fun onError(utteranceId: String?, errorCode: Int) {
                    Log.w(TAG, "TTS utterance error=$errorCode")
                    main.post { if (active) finish(null) }
                }
            })
            val utteranceId = "reminder-${UUID.randomUUID()}"
            val result = engine.speak(prompt, TextToSpeech.QUEUE_FLUSH, Bundle(), utteranceId)
            if (result == TextToSpeech.ERROR) finish(null)
        } catch (error: Exception) {
            Log.w(TAG, "TTS başlatılamadı", error)
            finish(null)
        }
    }

    private fun startRecognition() {
        if (!active) return
        if (ContextCompat.checkSelfPermission(appContext, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
            !SpeechRecognizer.isRecognitionAvailable(appContext)
        ) {
            finish(null)
            return
        }
        try {
            recognizer?.destroy()
            val speech = SpeechRecognizer.createSpeechRecognizer(appContext)
            recognizer = speech
            speech.setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    onStatus("Mikrofon açık · en fazla 5 sn dinliyor")
                }
                override fun onBeginningOfSpeech() = Unit
                override fun onRmsChanged(rmsdB: Float) = Unit
                override fun onBufferReceived(buffer: ByteArray?) = Unit
                override fun onEndOfSpeech() = Unit
                override fun onError(error: Int) {
                    Log.i(TAG, "SpeechRecognizer error=$error")
                    finish(null)
                }
                override fun onResults(results: Bundle?) {
                    val alternatives = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    finish(alternatives?.firstOrNull()?.trim()?.takeIf { it.isNotBlank() })
                }
                override fun onPartialResults(partialResults: Bundle?) = Unit
                override fun onEvent(eventType: Int, params: Bundle?) = Unit
            })
            val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                putExtra(RecognizerIntent.EXTRA_LANGUAGE, "tr-TR")
                putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "tr-TR")
                putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
                putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2_500L)
                putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1_800L)
                putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, appContext.packageName)
            }
            speech.startListening(intent)
            timeout?.let(main::removeCallbacks)
            timeout = Runnable { if (active) finish(null) }.also { main.postDelayed(it, LISTEN_WINDOW_MS) }
        } catch (error: Exception) {
            Log.w(TAG, "Sesli yanıt dinlemesi başlatılamadı", error)
            finish(null)
        }
    }

    private fun finish(transcript: String?) {
        if (!active) return
        active = false
        timeout?.let(main::removeCallbacks)
        timeout = null
        runCatching { recognizer?.cancel() }
        runCatching { recognizer?.destroy() }
        recognizer = null
        onStatus(null)
        val callback = finished
        finished = null
        callback?.invoke(transcript)
    }

    private fun cancelInternal(notify: Boolean) {
        if (active) {
            active = false
            timeout?.let(main::removeCallbacks)
            timeout = null
            runCatching { recognizer?.cancel() }
            runCatching { tts?.stop() }
            runCatching { recognizer?.destroy() }
            recognizer = null
            onStatus(null)
        }
        val callback = finished
        finished = null
        if (notify) callback?.invoke(null)
    }
}
