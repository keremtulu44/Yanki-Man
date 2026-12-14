package com.yanki.app

import android.os.Handler
import android.os.Looper
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap

/** Expo Speech cannot select an installed Android TTS package. This bridge can. */
class YankiTtsModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val engine = YankiTtsEngine(context)
    private val main = Handler(Looper.getMainLooper())

    override fun getName() = "YankiTts"

    @ReactMethod fun getEngines(promise: Promise) {
        main.post {
            try {
                val result = Arguments.createArray()
                engine.engineList().forEach { item ->
                    result.pushMap(Arguments.createMap().apply {
                        putString("name", item.name); putString("label", item.label); putInt("priority", item.priority)
                    })
                }
                promise.resolve(result)
            } catch (error: Exception) { promise.reject("TTS_ENGINES", error) }
        }
    }

    @ReactMethod fun getVoices(promise: Promise) {
        engine.voices { voices ->
            try {
                val result = Arguments.createArray()
                voices.forEach { voice ->
                    result.pushMap(Arguments.createMap().apply {
                        for ((key, value) in voice) if (value is String) putString(key, value) else if (value is Int) putInt(key, value)
                    })
                }
                promise.resolve(result)
            } catch (error: Exception) { promise.reject("TTS_VOICES", error) }
        }
    }

    @ReactMethod fun speak(text: String, options: ReadableMap, promise: Promise) {
        val language = if (options.hasKey("language") && !options.isNull("language")) options.getString("language") else null
        val voice = if (options.hasKey("voice") && !options.isNull("voice")) options.getString("voice") else null
        val selectedEngine = if (options.hasKey("engine") && !options.isNull("engine")) options.getString("engine") else null
        val pitch = if (options.hasKey("pitch") && !options.isNull("pitch")) options.getDouble("pitch").toFloat() else 1f
        val rate = if (options.hasKey("rate") && !options.isNull("rate")) options.getDouble("rate").toFloat() else 1f
        val systemDefault = options.hasKey("systemDefault") && !options.isNull("systemDefault") && options.getBoolean("systemDefault")
        engine.speak(text, language, pitch, rate, voice, selectedEngine, systemDefault) { promise.resolve(it) }
    }

    @ReactMethod fun stop(promise: Promise) { engine.stop { promise.resolve(null) } }

    override fun invalidate() { engine.release(); super.invalidate() }
}
