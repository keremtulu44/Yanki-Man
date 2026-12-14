package com.yanki.app

import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

/** Passes only API configuration; credentials are encrypted with Android Keystore. */
class YankiReminderAiModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val ai = YankiReminderAi(context)
    override fun getName() = "YankiReminderAi"

    @ReactMethod fun setConfig(url: String, key: String, model: String, promise: Promise) {
        try { ai.configure(url, key, model); promise.resolve(null) } catch (error: Exception) { promise.reject("REMINDER_AI_CONFIG", error) }
    }
}
