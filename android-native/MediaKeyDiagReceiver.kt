package com.yanki.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Yankı — medya tuşu / asistan olayı TEŞHİS alıcısı
 *
 * AMAÇ VE DÜRÜST SINIRLAR
 *
 * Bu sınıf bir TUŞ YAKALAYICI DEĞİLDİR. Üçlü basışı yakalamak için
 * MediaSession sahibi olmak gerekir ve bu, Gemini'nin çift basışını
 * ETKİLEYEBİLİR. Kullanıcı "Gemini çift basışı bozulmasın" dediği için
 * burada o yola GİRİLMEDİ.
 *
 * Bunun yerine yalnız GÖZLEM yapılır:
 *  • ACTION_MEDIA_BUTTON broadcast'i manifest üzerinden dinlenir.
 *  • Kim geldi, ne zaman geldi, kaç kez geldi kaydedilir.
 *
 * GÜNCELLEME (v1.3): tuş YAKALAMA artık `YankiMediaService` içinde —
 * kullanıcı onayıyla — iki yolla var (setOnMediaKeyListener / MediaSession).
 * Bu alıcı yine yalnız GÖZLEM yapar (teşhis); yakalama görevi yoktur.
 *
 * ÖNEMLİ TEKNİK GERÇEK:
 *  Android 5.0'dan beri ACTION_MEDIA_BUTTON sıralı (ordered) broadcast
 *  olarak öncelikli MediaSession'a gider; manifest alıcısı ÇOĞU ZAMAN
 *  çağrılmaz. Yani bu alıcının SESSİZ kalması "tuş gelmiyor" demek
 *  değildir — bu ancak cihazda ölçülerek anlaşılır.
 *
 *  Bluetooth kulaklık (Havit H655BT) tuşları AVRCP üzerinden Bluetooth
 *  süreci içinde sentezlenir ve InputDispatcher'dan geçmez; bu yüzden
 *  erişilebilirlik servisleri de göremez.
 *
 * Hiçbir kayıt kullanıcı içeriği taşımaz: yalnız olay türü ve zaman.
 */
class MediaKeyDiagReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "YankiMediaDiag"
        private const val PREFS = "yanki_diag"
        private const val KEY_EVENTS = "media_events"
        /** Bellekte tutulacak en fazla olay — sınırsız büyüme yok. */
        private const val MAX_EVENTS = 40

        /** JS tarafı bu anahtarla okur. */
        const val EVENTS_KEY = KEY_EVENTS

        /**
         * Kulaklık çıktı / Bluetooth koptu.
         *
         * BU ÖNEMLİ OLAN: `ACTION_AUDIO_BECOMING_NOISY` SIRALI OLMAYAN
         * (normal) bir broadcast'tir, yani manifest alıcısı GÜVENİLİR
         * biçimde çağrılır. Medya tuşundan farklı olarak bu gerçekten
         * çalışır ve Android'in kendi belgelerinde "kulaklık çıkınca
         * çalmayı durdur" için önerilen yoldur.
         *
         * Gizlilik için gerekli: özel yanıt hoparlörden sürmesin.
         */
        const val ACTION_NOISY = "android.media.AUDIO_BECOMING_NOISY"

        private val timeFmt = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)

        /**
         * JS tarafı bu dosyayı okur.
         * `context.filesDir` == expo-file-system'in `documentDirectory` kökü,
         * yani JS `documentDirectory + 'media-diag.json'` ile aynı dosya.
         * Ayrı bir native modül köprüsü gerekmez.
         */
        private const val FILE_NAME = "media-diag.json"

        fun readEvents(ctx: Context): String {
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            return prefs.getString(KEY_EVENTS, "[]") ?: "[]"
        }

        fun clearEvents(ctx: Context) {
            ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .remove(KEY_EVENTS).apply()
            try {
                java.io.File(ctx.filesDir, FILE_NAME).delete()
            } catch (e: Exception) {
                Log.w(TAG, "temizleme hatası: ${e.message}")
            }
        }

        /** En yeni olay başta, MAX_EVENTS ile sınırlı. */
        private fun append(ctx: Context, rec: JSONObject) {
            val prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val arr = try {
                JSONArray(prefs.getString(KEY_EVENTS, "[]") ?: "[]")
            } catch (e: Exception) {
                JSONArray()
            }
            val out = JSONArray()
            out.put(rec)
            var i = 0
            while (i < arr.length() && out.length() < MAX_EVENTS) {
                out.put(arr.get(i))
                i++
            }
            val json = out.toString()
            prefs.edit().putString(KEY_EVENTS, json).apply()

            // JS okuyabilsin: kendi kendimize atomik yazmıyoruz, tek küçük dosya.
            try {
                java.io.File(ctx.filesDir, FILE_NAME).writeText(json)
            } catch (e: Exception) {
                Log.w(TAG, "dosya yazma hatası: ${e.message}")
            }
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val isNoisy = action == AudioManager.ACTION_AUDIO_BECOMING_NOISY
        if (!isNoisy && action != Intent.ACTION_MEDIA_BUTTON && action != "android.intent.action.ASSIST") return

        val now = System.currentTimeMillis()
        val rec = JSONObject()
        rec.put("at", now)
        rec.put("clock", timeFmt.format(Date(now)))
        rec.put("action", action)
        rec.put("kind", if (isNoisy) "noisy" else "media")
        // Not: "source" olay ANINDAKİ rotayı yazar. Noisy olayında bu
        // genellikle zaten hoparlördür (çıkış yeni değişti) — kesme kararı
        // bu alana değil olay türüne dayanır.

        // Tuş ALGILANDIYSA hangi tuş + basış sayısı (noisy olayında tuş yok)
        if (!isNoisy && Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
            val ev: android.view.KeyEvent? =
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, android.view.KeyEvent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
                }
            if (ev != null) {
                rec.put("keyCode", ev.keyCode)
                rec.put("keyName", keyName(ev.keyCode))
                rec.put("repeat", ev.repeatCount)
                rec.put("downTime", ev.downTime)
                rec.put("eventTime", ev.eventTime)
            }
        }
        rec.put("source", describeSource(context))

        append(context, rec)

        if (isNoisy) {
            Log.i(TAG, "kulaklık/BT ayrıldı @ ${rec.optString("clock")}")
        } else {
            Log.i(TAG, "medya olayı: ${rec.optString("keyName")} @ ${rec.optString("clock")}")
        }
    }

    private fun keyName(code: Int): String = when (code) {
        android.view.KeyEvent.KEYCODE_HEADSETHOOK -> "HEADSETHOOK"
        android.view.KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "PLAY_PAUSE"
        android.view.KeyEvent.KEYCODE_MEDIA_PLAY -> "PLAY"
        android.view.KeyEvent.KEYCODE_MEDIA_PAUSE -> "PAUSE"
        android.view.KeyEvent.KEYCODE_MEDIA_NEXT -> "NEXT"
        android.view.KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "PREVIOUS"
        android.view.KeyEvent.KEYCODE_MEDIA_STOP -> "STOP"
        android.view.KeyEvent.KEYCODE_MEDIA_REWIND -> "REWIND"
        android.view.KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "FAST_FORWARD"
        android.view.KeyEvent.KEYCODE_MEDIA_RECORD -> "RECORD"
        android.view.KeyEvent.KEYCODE_VOICE_ASSIST -> "VOICE_ASSIST"
        android.view.KeyEvent.KEYCODE_ASSIST -> "ASSIST"
        else -> "KEYCODE_$code"
    }

    /**
     * Ses çıkış rotası — YALNIZ çıkış. Giriş rotası bu API ile ölçülemez;
     * ayrı AudioRecord rotası SpeechRecognizer'ın rotasını kanıtlamaz.
     */
    private fun describeSource(ctx: Context): String {
        return try {
            val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val bt = am.isBluetoothA2dpOn
            val wired = am.isWiredHeadsetOn
            when {
                bt -> "bluetooth_out"
                wired -> "wired_out"
                else -> "speaker_out"
            }
        } catch (e: Exception) {
            "unknown"
        }
    }
}
