package com.yanki.app

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.speech.tts.Voice
import android.util.Log
import java.util.Locale
import java.util.UUID

/** Shared Android engine selection for foreground speech and due reminders. */
internal class YankiTtsEngine(context: Context) {
    private val app = context.applicationContext
    private val main = Handler(Looper.getMainLooper())
    private val engines = linkedMapOf<String, TextToSpeech>()
    private val initializing = mutableMapOf<String, MutableList<(TextToSpeech?) -> Unit>>()
    private val inFlight = mutableMapOf<String, String>()
    private var run = 0
    private var current: TextToSpeech? = null
    private var currentDone: ((String) -> Unit)? = null
    private var currentTimeout: Runnable? = null

    data class Engine(val name: String, val label: String, val priority: Int)

    fun engineList(): List<Engine> = try {
        val packageManager = app.packageManager
        val intent = Intent(TextToSpeech.Engine.INTENT_ACTION_TTS_SERVICE)
        packageManager.queryIntentServices(intent, 0).mapNotNull { resolve ->
            val service = resolve.serviceInfo ?: return@mapNotNull null
            val label = runCatching { service.loadLabel(packageManager).toString() }.getOrDefault(service.packageName)
            Engine(service.packageName, label, priority(service.packageName, label))
        }.distinctBy { it.name }.sortedWith(compareBy<Engine> { it.priority }.thenBy { it.label.lowercase(Locale.ROOT) })
    } catch (error: Exception) {
        Log.w(TAG, "TTS motorları okunamadı", error)
        emptyList()
    }

    private fun priority(pkg: String, label: String): Int = when {
        pkg.contains("hayai", true) || label.contains("hayai", true) || label.contains("hayaı", true) -> 0
        pkg == "com.google.android.tts" || pkg.contains("google.android.tts", true) -> 1
        else -> 2
    }

    fun voices(done: (List<Map<String, Any>>) -> Unit) {
        main.post {
            val list = engineList().filter { it.priority < 2 }
            if (list.isEmpty()) { done(emptyList()); return@post }
            val result = mutableListOf<Map<String, Any>>()
            var left = list.size
            for (engine in list) {
                prepare(engine.name) { tts ->
                    if (tts != null) {
                        val available = try { tts.voices ?: emptySet<Voice>() } catch (_: Exception) { emptySet<Voice>() }
                        for (voice in available) {
                            if (!voice.locale.language.equals("tr", true)) continue
                            val language = voice.locale.toLanguageTag()
                            if (voice.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) == true) continue
                            val requiresNetwork = voice.isNetworkConnectionRequired || voice.features?.contains("network") == true
                            result.add(mapOf(
                                "id" to voice.name, "name" to (voice.name.ifBlank { engine.label }),
                                "language" to language, "quality" to voice.quality.toString(),
                                "networkStatus" to if (requiresNetwork) "network" else "local",
                                "engine" to engine.name, "engineLabel" to engine.label, "priority" to engine.priority,
                            ))
                        }
                    }
                    left--
                    if (left == 0) {
                        val sorted = result.sortedWith(compareBy<Map<String, Any>> { (it["priority"] as? Int) ?: 2 }
                            .thenBy { if (it["networkStatus"] == "local") 0 else 1 }
                            .thenByDescending { (it["quality"] as? String)?.toIntOrNull() ?: 0 })
                        done(sorted.distinctBy { "${it["engine"]}:${it["id"]}" })
                    }
                }
            }
        }
    }

    fun speak(
        text: String, language: String?, pitch: Float, rate: Float, voice: String?, engine: String?,
        systemDefault: Boolean, done: (String) -> Unit,
    ) {
        main.post {
            val token = ++run
            stopCurrent("stopped")
            val available = engineList()
            val preferred = available.filter { it.priority < 2 }.map { it.name }.toMutableList()
            if (engine != null && available.any { it.name == engine && (systemDefault || it.priority < 2) }) preferred.add(0, engine)
            if (systemDefault) { preferred.clear(); preferred.add("") }
            val candidates = preferred.distinct()
            if (candidates.isEmpty()) { done("error:HayaiTTS veya Google Türkçe TTS motoru bulunamadı."); return@post }
            var at = 0
            fun attempt() {
                if (token != run) { done("stopped"); return }
                if (at >= candidates.size) { done("error:HayaiTTS ve Google Türkçe TTS motorları konuşmayı tamamlayamadı."); return }
                val packageName = candidates[at++]
                prepare(packageName) { tts ->
                    if (token != run) { done("stopped"); return@prepare }
                    if (tts == null) { attempt(); return@prepare }
                    val locale = try { Locale.forLanguageTag(language ?: "tr-TR") } catch (_: Exception) { Locale("tr", "TR") }
                    val languageStatus = try { tts.setLanguage(locale) } catch (_: Exception) { TextToSpeech.LANG_NOT_SUPPORTED }
                    if (languageStatus == TextToSpeech.LANG_MISSING_DATA || languageStatus == TextToSpeech.LANG_NOT_SUPPORTED) { attempt(); return@prepare }
                    if (!voice.isNullOrBlank()) {
                        val match = try { tts.voices?.firstOrNull { it.name == voice && it.locale.language.equals(locale.language, true) } } catch (_: Exception) { null }
                        if (match != null && tts.setVoice(match) != TextToSpeech.SUCCESS) { attempt(); return@prepare }
                    }
                    current = tts
                    val utterance = "yanki-${UUID.randomUUID()}"
                    inFlight[packageName] = utterance
                    currentDone = callback@ { result ->
                        if (token != run) { done("stopped"); return@callback }
                        if (result.startsWith("error:")) attempt() else done(result)
                    }
                    try {
                        tts.setPitch(pitch)
                        tts.setSpeechRate(rate)
                        tts.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                        tts.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                            override fun onStart(utteranceId: String?) = Unit
                            override fun onDone(utteranceId: String?) { main.post { if (utterance == utteranceId) finish(utterance, "done") } }
                            override fun onStop(utteranceId: String?, interrupted: Boolean) { main.post { if (utterance == utteranceId) finish(utterance, "stopped") } }
                            @Deprecated("Deprecated in Java") override fun onError(utteranceId: String?) { main.post { if (utterance == utteranceId) finish(utterance, "error:Android TTS hata döndürdü.") } }
                            override fun onError(utteranceId: String?, errorCode: Int) { main.post { if (utterance == utteranceId) finish(utterance, "error:Android TTS hata kodu $errorCode") } }
                        })
                        val started = tts.speak(text, TextToSpeech.QUEUE_FLUSH, Bundle(), utterance)
                        if (started == TextToSpeech.ERROR) { finish(utterance, "error:Android TTS başlatılamadı."); return@prepare }
                        currentTimeout = Runnable { finish(utterance, "error:Android TTS tamamlanma yanıtı vermedi.") }.also {
                            main.postDelayed(it, (9000L + text.length * 95L).coerceAtMost(90000L))
                        }
                    } catch (error: Exception) {
                        Log.w(TAG, "TTS konuşma başlatılamadı", error)
                        finish(utterance, "error:${error.message ?: "TTS hatası"}")
                    }
                }
            }
            attempt()
        }
    }

    private fun finish(utterance: String, result: String) {
        if (inFlight[currentPackage()] != utterance) return
        inFlight.remove(currentPackage())
        currentTimeout?.let(main::removeCallbacks)
        currentTimeout = null
        val callback = currentDone
        currentDone = null
        if (result.startsWith("error:")) runCatching { current?.stop() }
        callback?.invoke(result)
    }

    private fun currentPackage(): String = current?.let { engine -> engines.entries.firstOrNull { it.value === engine }?.key } ?: ""

    fun stop(done: (() -> Unit)? = null) { main.post { run++; stopCurrent("stopped"); done?.invoke() } }

    private fun stopCurrent(result: String) {
        currentTimeout?.let(main::removeCallbacks)
        currentTimeout = null
        val callback = currentDone
        currentDone = null
        inFlight.clear()
        runCatching { current?.stop() }
        callback?.invoke(result)
    }

    private fun prepare(packageName: String, done: (TextToSpeech?) -> Unit) {
        engines[packageName]?.let { done(it); return }
        val queue = initializing[packageName]
        if (queue != null) { queue.add(done); return }
        val waiters = mutableListOf(done)
        initializing[packageName] = waiters
        var completed = false
        var instance: TextToSpeech? = null
        val timeout = Runnable {
            if (completed) return@Runnable
            completed = true
            initializing.remove(packageName)
            val copy = waiters.toList(); waiters.clear()
            runCatching { instance?.shutdown() }
            copy.forEach { it(null) }
        }
        main.postDelayed(timeout, 3500L)
        try {
            instance = if (packageName.isBlank()) TextToSpeech(app) { status -> main.post {
                if (completed) return@post
                completed = true; main.removeCallbacks(timeout)
                initializing.remove(packageName)
                if (status == TextToSpeech.SUCCESS && instance != null) engines[packageName] = instance!! else runCatching { instance?.shutdown() }
                val copy = waiters.toList(); waiters.clear(); copy.forEach { it(if (status == TextToSpeech.SUCCESS) engines[packageName] else null) }
            } } else TextToSpeech(app, { status -> main.post {
                if (completed) return@post
                completed = true; main.removeCallbacks(timeout)
                initializing.remove(packageName)
                if (status == TextToSpeech.SUCCESS && instance != null) engines[packageName] = instance!! else runCatching { instance?.shutdown() }
                val copy = waiters.toList(); waiters.clear(); copy.forEach { it(if (status == TextToSpeech.SUCCESS) engines[packageName] else null) }
            } }, packageName)
        } catch (error: Exception) {
            main.removeCallbacks(timeout)
            completed = true; initializing.remove(packageName)
            val copy = waiters.toList(); waiters.clear(); copy.forEach { it(null) }
            Log.w(TAG, "TTS motoru açılamadı: $packageName", error)
        }
    }

    fun release() { main.post { run++; stopCurrent("stopped"); engines.values.forEach { runCatching { it.shutdown() } }; engines.clear() } }

    companion object { private const val TAG = "YankiTtsEngine" }
}
