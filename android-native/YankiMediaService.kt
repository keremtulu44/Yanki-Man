package com.yanki.app

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioPlaybackConfiguration
import android.media.AudioTrack
import android.media.session.MediaSession
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.util.Log
import android.view.KeyEvent
import com.facebook.react.ReactApplication
import com.facebook.react.bridge.Arguments
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.lang.reflect.InvocationTargetException
import java.lang.reflect.Method
import java.lang.reflect.Proxy
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Yankı — her zaman açık yakalama servisi (FGS + medya tuşu yolları)
 *
 * AMAÇ
 *  Kulaklık (Bluetooth AVRCP) medya tuşu basışını yakalayıp, eşleşme
 *  olduğunda JS tarafına `yankiMediaKey` olayı göndermek. Mikrofon sürekli
 *  açık DEĞİLDİR: servis yalnız tuş bekler; eşleşince JS dinlemeye başlar.
 *
 * İKİ YOL (ikisi birden — kullanıcı kararı)
 *  1) GELİŞMİŞ (Path B): `MediaSessionManager.setOnMediaKeyListener`
 *     reflection ile. Sistem her medya tuşunu her session'dan ÖNCE bu
 *     dinleyiciye sorar: `true` = tüket (müziğe gitmez), `false` = ilet,
 *     cevap yoksa 1000 ms içinde sistem kendisi iletir. Tek sınır:
 *     `SET_MEDIA_KEY_LISTENER` izni yalnız `adb shell pm grant` ile verilir
 *     (Tasker'ın da kullandığı yol). İzin yoksa yola ÇÖKÜLMEZ.
 *  2) TEMEL (Path A): aktif MediaSession. Medya tuşları yalnız "media
 *     button session"a gider ve bu session ses ÇALAN UID'den seçilir
 *     (AOSP MediaSessionStack). Bizim TTS sesi motorun UID'inde çaldığı
 *     için tuşu tutmak adına sessiz AudioTrack (chirp) ile kendi UID'imizi
 *     ses listesine sokarız; eşleşmeyen tuşlar bildirim erişimi
 *     (getActiveSessions + MediaController.dispatchMediaButtonEvent) ile
 *     müziğe iletilir. Bildirim erişimi yoksa bu yol KURULMAZ (tuşu tutup
 *     iletememek müziği bozar).
 *
 * DÜRÜST SINIRLAR (cihazda doğrulanacak)
 *  - Yol A: müzik AKTİF çalarken tuşlar müzik uygulamasına gider → üçlü
 *    basış o an yakalanmaz (sistem kuralı). Müzik durunca chirp geri alır.
 *  - Yol B: reflection gizli API'dir; yeni Android sürümünde kalkarsa
 *    durum alanı `unavailable` der, çökme olmaz.
 *  - Sistem çapında TEK dinleyici slotu vardır; başka bir uygulama tutuyorsa
 *    kayıt sessizce yutulur → RECORD tuşuyla SONDAYLA tespit edilir.
 *  - Servis yalnız uygulama açılışından itibaren çalışır (boot receiver
 *    yok); süreç ölürse START_STICKY ile geri döner.
 *
 * DOSYA KÖPRÜSÜ (JS ↔ native, modül yok)
 *  - `keymap.json`      UI→native: yapılandırma (FileObserver ile yeniden okunur)
 *  - `media-keymap.json` native→UI: tuş olayları + tetik kaydı (en yeni başta)
 *  - `media-service.json` native→UI: 30 sn kalp atışı + yol/izin durumu
 *  `context.filesDir` == expo-file-system `documentDirectory` kökü.
 */
class YankiMediaService : Service() {

    companion object {
        private const val TAG = "YankiMediaService"
        const val ACTION_REMINDER_ALARM = "com.yanki.app.ACTION_REMINDER_ALARM"

        /**
         * Orta tuş ailesi — tetik bu aileden biriyken ailenin her üyesi
         * basış sayılır. Neden tek kod yetmiyor:
         *  • Android 12+ MediaSessionService AVRCP play/pause'u duruma göre
         *    KEYCODE_MEDIA_PLAY (126) / KEYCODE_MEDIA_PAUSE (127) olarak
         *    enjekte eder; KEYCODE_MEDIA_PLAY_PAUSE (85) hiç gelmeyebilir.
         *  • Bazı kulaklıklar/kablolar orta tuşu HEADSETHOOK (79) gönderir.
         *  • Uygulama kendi komutlarını (play/pause) da bu aileden yollar;
         *    yankıları pendingResend ile ayıklanır (aşağıda).
         */
        private val MIDDLE_KEYS = setOf(
            KeyEvent.KEYCODE_HEADSETHOOK,
            KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE,
            KeyEvent.KEYCODE_MEDIA_PLAY,
            KeyEvent.KEYCODE_MEDIA_PAUSE,
        )
        private const val NOTIF_ID = 7301
        private const val CHANNEL_ID = "yanki-service"

        private const val KEYMAP_FILE = "keymap.json"
        private const val EVENTS_FILE = "media-keymap.json"
        private const val SERVICE_FILE = "media-service.json"
        private const val MEDIA_CMD_FILE = "media-cmd.json"
        private const val MEDIA_CMD_ACK_FILE = "media-cmd-ack.json"
        private const val REMINDERS_FILE = "yanki-reminders-native.json"
        private const val REMINDER_STATE_FILE = "yanki-reminder-state.json"
        private const val REMINDER_ACTIONS_FILE = "yanki-reminder-actions.json"
        private const val MAX_EVENTS = 40

        private const val HEARTBEAT_MS = 30_000L
        private const val CHIRP_MIN_INTERVAL_MS = 5_000L
        private const val PROBE_MS = 500L

        /** JS tarafı `DeviceEventEmitter.addListener` ile dinler. */
        const val EVENT_NAME = "yankiMediaKey"

        /** Yalnız `adb shell pm grant` ile verilebilir (development seviyesi). */
        const val PERMISSION = "android.permission.SET_MEDIA_KEY_LISTENER"

        private const val PATH_LISTENER = "listener"
        private const val PATH_SESSION = "session"
        private const val PATH_NONE = "none"

        @Volatile
        private var running = false

        /**
         * MainActivity'den çağrılır (onCreate/onResume). İzin yoksa
         * başlatılmaz — API 34+ mikrofon FGS'i RECORD_AUDIO olmadan
         * startForeground fırlatır (crash döngüsü önlenir).
         */
        fun startIfReady(ctx: Context, reminderAlarm: Boolean = false) {
            if (ctx.checkSelfPermission(RECORD_AUDIO_PERM) != PackageManager.PERMISSION_GRANTED) {
                Log.i(TAG, "başlatılmadı: RECORD_AUDIO izni yok")
                return
            }
            val intent = Intent(ctx, YankiMediaService::class.java).apply {
                if (reminderAlarm) action = ACTION_REMINDER_ALARM
            }
            try {
                if (running) {
                    // Deliver the alarm to the existing foreground service without
                    // trying to start a second foreground-service instance.
                    if (reminderAlarm) ctx.startService(intent)
                    return
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    ctx.startForegroundService(intent)
                } else {
                    ctx.startService(intent)
                }
            } catch (e: Exception) {
                Log.w(TAG, "servis başlatma/alarm teslim hatası: ${e.message}")
            }
        }

        private const val RECORD_AUDIO_PERM = android.Manifest.permission.RECORD_AUDIO
    }

    /* worker: tüm mantık (tuş durum makinesi, dosyalar, dinleyici) tek iş parçacığında */
    private lateinit var workerThread: HandlerThread
    private lateinit var worker: Handler
    private lateinit var mainHandler: Handler
    private lateinit var audioManager: AudioManager
    private var reminderVoice: YankiReminderVoice? = null
    private var reminderObserver: android.os.FileObserver? = null
    private var reminderTicker: Runnable? = null
    private var activeReminderId: String? = null // worker thread only
    @Volatile private var reminderVoiceStatus: String? = null

    private var initialized = false

    /* --- yapılandırma (keymap.json), worker üzerinde güncellenir --- */
    @Volatile private var enabled = true
    @Volatile private var capture = false
    @Volatile private var triggerKeyCode = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
    @Volatile private var taps = 3
    @Volatile private var windowMs = 700L
    @Volatile private var holdMs = 0L // >0 → jest "basılı tutma" eşiği (ms)
    @Volatile private var comboMs = 0L // >0 → ses kombosu (yukarı→aşağı) penceresi (ms)
    @Volatile private var lastComboAt = 0L
    @Volatile private var volEvents = 0 // servis başından beri gelen STREAM_MUSIC yayını (teşhis)
    // Ses kombosu makine durumu — yalnız worker (lib/volume-combo.ts ile senkron)
    private var comboArmedAt: Long? = null
    private var comboCooldownUntil = 0L
    private var comboLastOld = Int.MIN_VALUE
    private var comboLastNew = Int.MIN_VALUE
    private var comboLastAt = 0L

    /* --- yol durumu --- */
    private var path = PATH_NONE
    private var listenerRegistered = false
    private var listenerPassOnly = false   // izin geri alındı ama kayıt duruyor → yalnız geçir
    private var sessionActive = false
    private var lastError: String? = null
    private var slotOwned: Boolean? = null  // sondayla sonucu (null = henüz yok)

    /* --- tuş durum makinesi (yalnız worker) --- */
    private val buffered = mutableListOf<KeyEvent>()
    private var pressCount = 0
    private var expiry: Runnable? = null
    private val pendingResend = mutableSetOf<String>()  // "keyCode:action:eventTime"
    private var upAfter: Int = UP_NONE                   // UP_NONE / UP_CONSUME / UP_PASS
    private var holdFire: Runnable? = null               // basılı tutma zamanlayıcısı (worker)

    /* --- yakalama teşhis sayacı (yalnız worker; pass'e dokunmaz) ---
     * Yakalama modunda GERÇEK makinenin ne sayacağını log/UI gösterir:
     * "capture 1/3 → 2/3 → capture match 3/3". Kalibrasyon protokolü
     * (1/2/3/uzun basış → logcat) bu satırlarla doğrudan okunur. */
    private var capCount = 0
    private var capLastDownAt = 0L

    /* --- yol A: session + chirp --- */
    private var session: MediaSession? = null
    private var chirpedAt = 0L
    private var foreignPlaying = false
    private var chirpRegistered = false

    /* --- teşhis --- */
    private var lastKeyAt = 0L
    private var lastTriggerAt = 0L
    private val timeFmt = SimpleDateFormat("HH:mm:ss.SSS", Locale.US)

    /* ================================================================ */
    /* yaşam döngüsü                                                     */
    /* ================================================================ */

    /** Servis bind edilmez — yalnız `startService`/`startForegroundService`. */
    override fun onBind(intent: Intent): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        workerThread = HandlerThread("YankiMedia").apply { start() }
        worker = Handler(workerThread.looper)
        mainHandler = Handler(android.os.Looper.getMainLooper())
        audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        reminderVoice = YankiReminderVoice(this, { status ->
            reminderVoiceStatus = status
            updateNotification()
        }, ::privateOutput)
        registerVolumeReceiver()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        // API 34+: mikrofon tipi RECORD_AUDIO ister; sticky yeniden başlatmada
        // izin gitmişse SecurityException yakalanır ve servis temiz durur.
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                startForeground(
                    NOTIF_ID, buildNotification(),
                    android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE,
                )
            } else {
                startForeground(NOTIF_ID, buildNotification())
            }
            running = true
        } catch (e: Exception) {
            Log.w(TAG, "startForeground başarısız: ${e.message}")
            stopSelf()
            return START_NOT_STICKY
        }

        val isReminderAlarm = intent?.action == ACTION_REMINDER_ALARM
        worker.post {
            if (!initialized) {
                initialized = true
                loadConfig()
                watchKeymap()
                watchReminders()
                startHeartbeat()
                startReminderTicker()
            }
            ensurePath()
            if (isReminderAlarm) {
                processDueReminder()
                scheduleNextReminderCheck()
            }
        }
        return START_STICKY
    }

    override fun onDestroy() {
        running = false
        try {
            unregisterReceiver(volumeReceiver)
        } catch (_: Exception) { /* geç */ }
        // Önce dinleyiciyi geçirme moduna al, sonra bırak — eldeki tuşlar
        // bu sırada bile normal akışa düşsün.
        listenerPassOnly = true
        try {
            if (listenerRegistered) {
                MediaKeyListenerApi.setMethod?.invoke(sessionManager(), null, null)
                listenerRegistered = false
            }
        } catch (e: Exception) {
            Log.w(TAG, "dinleyici bırakma hatası (process ölünce çözülür): ${e.message}")
        }
        teardownSession()
        try {
            expiry?.let { worker.removeCallbacks(it) }
            holdFire?.let { worker.removeCallbacks(it) }
            keymapObserver?.stopWatching()
            mediaCmdObserver?.stopWatching()
            reminderObserver?.stopWatching()
            reminderTicker?.let { worker.removeCallbacks(it) }
            reminderVoice?.cancel()
            workerThread.quitSafely()
        } catch (_: Exception) { /* geç */ }
        super.onDestroy()
    }

    /* ================================================================ */
    /* yol seçimi                                                        */
    /* ================================================================ */

    /**
     * İzin/erişim durumuna göre yolu hizalar. Worker üzerinde.
     * [retrySlot]: slot başkasındaydıysa (probe=false) yeniden dene — yalnız
     * 30 sn kalp atışı `true` geçirir; probe sonucu hemen tekrar denemesin
     * diye diğer çağrılar `false` ile sınırlıdır.
     */
    private fun ensurePath(retrySlot: Boolean = false) {
        val granted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && isListenerGranted()
        val notif = notificationListenerEnabled()

        if (retrySlot && granted && listenerRegistered && slotOwned == false) {
            try {
                MediaKeyListenerApi.setMethod?.invoke(sessionManager(), null, null)
                listenerRegistered = false
                listenerPassOnly = false
                slotOwned = null
            } catch (e: Exception) {
                Log.i(TAG, "yeniden deneme öncesi bırakma başarısız: ${e.message}")
            }
        }

        if (granted && !listenerRegistered) registerListener()

        if (!granted && listenerRegistered) {
            // İzin sonradan alındıysa kayıt hâlâ yaşıyor olabilir (sistem
            // bırakmayı reddeder); geçirmeye al ve yine de temel yola geç.
            listenerPassOnly = true
            try {
                MediaKeyListenerApi.setMethod?.invoke(sessionManager(), null, null)
                listenerRegistered = false
                listenerPassOnly = false
            } catch (e: Exception) {
                Log.i(TAG, "dinleyici bırakılamadı → geçirme modu: ${e.message}")
            }
        }

        path = when {
            listenerRegistered && !listenerPassOnly -> PATH_LISTENER
            sessionActive -> PATH_SESSION
            else -> PATH_NONE
        }

        // Temel yol: bildirim erişimi varsa session kur (tuşu tut + iletilsin).
        if (notif) ensureSession() else teardownSession()

        path = when {
            listenerRegistered && !listenerPassOnly -> PATH_LISTENER
            sessionActive -> PATH_SESSION
            else -> PATH_NONE
        }

        Log.i(TAG, "yol=$path listener=$listenerRegistered session=$sessionActive notif=$notif")
        writeHeartbeat()
        updateNotification()
    }

    private fun sessionManager(): MediaSessionManager? =
        getSystemService(Context.MEDIA_SESSION_SERVICE) as? MediaSessionManager

    private fun isListenerGranted(): Boolean =
        checkSelfPermission(PERMISSION) == PackageManager.PERMISSION_GRANTED

    private fun notificationListenerEnabled(): Boolean {
        val flat = ComponentName(this, YankiNotificationListener::class.java).flattenToString()
        val list = Settings.Secure.getString(contentResolver, "enabled_notification_listeners")
            ?: return false
        return list.split(':').any { it.equals(flat, ignoreCase = true) }
    }

    /* ================================================================ */
    /* yol B — setOnMediaKeyListener (reflection)                        */
    /* ================================================================ */

    private val listenerProxy: Any? by lazy {
        MediaKeyListenerApi.listenerClass?.let { cls ->
            Proxy.newProxyInstance(
                YankiMediaService::class.java.classLoader,
                arrayOf(cls),
            ) { proxy, method, args ->
                when (method.name) {
                    "onMediaKey" -> onMediaKey(args?.getOrNull(0) as? KeyEvent)
                    "hashCode" -> System.identityHashCode(proxy)
                    "equals" -> proxy === args?.getOrNull(0)
                    "toString" -> "YankiMediaKeyListener"
                    else -> null
                }
            }
        }
    }

    private fun registerListener() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            lastError = "setOnMediaKeyListener Android 8.0+ ister"
            return
        }
        if (!isListenerGranted()) {
            lastError =
                "SET_MEDIA_KEY_LISTENER yok (adb shell pm grant $packageName $PERMISSION)"
            return
        }
        val sm = sessionManager()
        val method = MediaKeyListenerApi.setMethod
        val proxy = listenerProxy
        if (sm == null || method == null || proxy == null) {
            lastError = "gizli API yok: ${MediaKeyListenerApi.lookupError?.message}"
            return
        }
        try {
            method.invoke(sm, proxy, worker)
        } catch (e: Exception) {
            val cause = (e as? InvocationTargetException)?.targetException ?: e
            lastError = if (cause is SecurityException) {
                "izin reddedildi (adb shell pm grant $packageName $PERMISSION)"
            } else {
                "dinleyici kaydı başarısız: ${cause.javaClass.simpleName}: ${cause.message}"
            }
            Log.w(TAG, lastError!!)
            return
        }
        listenerRegistered = true
        listenerPassOnly = false
        lastError = null
        slotOwned = null   // sondayla sıfırlanıyor (probe uçuşta → null)
        startProbe()
        Log.i(TAG, "yol B kaydı başarılı (setOnMediaKeyListener)")
    }

    /**
     * Sistem çapında TEK slot vardır; başkası tutuyorsa kayıt hata vermeden
     * yutulur. Kendi kendimize etiketli bir RECORD çifti gönderip bu
     * dinleyiciye geri dönüp dönmediğine bakarız (like-current-song deseni).
     */
    private val probe = SlotProbe()
    private val concludeProbe = Runnable {
        slotOwned = probe.conclude()
        if (slotOwned == true) {
            Log.i(TAG, "dinleyici slotu bizde")
            writeHeartbeat()
        } else {
            // Sistem bizi YUTTU (tek slot, başkası tutuyor): algılamayı
            // geçme moduna al ki yol A (varsa) devreye girsin. Yeniden
            // deneme yalnız kalp atışında (retrySlot) yapılır.
            lastError = "başka bir uygulama medya tuşu dinleyicisini tutuyor"
            listenerPassOnly = true
            Log.w(TAG, lastError!!)
            ensurePath()
        }
    }

    private fun startProbe() {
        val t = SystemClock.uptimeMillis()
        probe.begin(t)
        runCatching {
            audioManager.dispatchMediaKeyEvent(
                KeyEvent(t, t, KeyEvent.ACTION_DOWN, KeyEvent.KEYCODE_MEDIA_RECORD, 0),
            )
            audioManager.dispatchMediaKeyEvent(
                KeyEvent(t, t, KeyEvent.ACTION_UP, KeyEvent.KEYCODE_MEDIA_RECORD, 0),
            )
        }
        worker.removeCallbacks(concludeProbe)
        worker.postDelayed(concludeProbe, PROBE_MS)
    }

    /** Dinleyici yanıtı: `true` tuşu tutar (müziğe gitmez). Worker üzerinde. */
    private fun onMediaKey(event: KeyEvent?): Boolean {
        if (event == null) return false
        if (listenerPassOnly) return false   // izin kalktı → her şey normal akışa
        return handleKey(event, PATH_LISTENER)
    }

    /* ================================================================ */
    /* yol A — MediaSession + sessiz ses (chirp)                         */
    /* ================================================================ */

    private val sessionCallback = object : MediaSession.Callback() {
        override fun onMediaButtonEvent(intent: Intent): Boolean {
            @Suppress("DEPRECATION")
            val ev: KeyEvent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT, KeyEvent::class.java)
            } else {
                intent.getParcelableExtra(Intent.EXTRA_KEY_EVENT)
            }
            if (ev == null) return false
            // Tuş bu session'a ZATEN yönlendirildi; `false` = olay düşer
            // (sistem başka session'a yeniden göndermez). Bu yüzden yol A'da
            // her zaman `true` döneriz; iletilmesi gereken olayı kendimiz
            // yabancı session'a iletiriz.
            handleKey(ev, PATH_SESSION)
            return true
        }
    }

    private fun ensureSession() {
        if (sessionActive) return
        try {
            val s = MediaSession(this, "YankiMedia")
            s.setCallback(sessionCallback)
            s.setPlaybackState(
                PlaybackState.Builder()
                    .setState(PlaybackState.STATE_PAUSED, 0L, 0f)
                    .build(),
            )
            s.isActive = true
            session = s
            sessionActive = true
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                audioManager.registerAudioPlaybackCallback(playbackCallback, worker)
                chirpRegistered = true
                evalInitialPlayback()
            } else {
                // API 24-25: değişim dinleyicisi yok → yalnız açılışta chirp.
                maybeChirp()
            }
            Log.i(TAG, "yol A kuruldu (MediaSession + bildirim erişimi)")
        } catch (e: Exception) {
            lastError = "MediaSession kurulamadı: ${e.message}"
            Log.w(TAG, lastError!!)
        }
    }

    private fun teardownSession() {
        if (chirpRegistered) {
            runCatching { audioManager.unregisterAudioPlaybackCallback(playbackCallback) }
            chirpRegistered = false
        }
        try {
            session?.release()
        } catch (_: Exception) { /* geç */ }
        session = null
        sessionActive = false
    }

    /**
     * Tuşu TUTMAK için gereken ses: medya tuşları ses çalan UID'den seçim
     * alır; session'ımız sessiz çalan bir AudioTrack ile aday olur. Veri
     * sıfırdır (sessizlik), oynatma durumu STARTED olduğu için sistem
     * sayar. Müzik yeniden çalmaya başlayınca tuş ona geçer; müzik durunca
     * bu callback chirp'i tekrar tetikler.
     */
    private val playbackCallback = object : AudioManager.AudioPlaybackCallback() {
        override fun onPlaybackConfigChanged(configs: MutableList<AudioPlaybackConfiguration>) {
            // Bu callback yalnız ZAMANLAMA sinyalidir: "bir oynatma değişti".
            // Hangi paketin çaldığı gizli API'de (`isActive`/`getClientUid`
            // @SystemApi — public SDK'da yok) → yeniden public yoldan sorulur.
            val foreign = foreignPlayingNow()
            val was = foreignPlaying
            foreignPlaying = foreign
            if (was && !foreign) maybeChirp()   // müzik durdu → tuşu geri al
        }
    }

    /**
     * Yabancı (bizim olmayan) bir paket şu anda çalıyor mu?
     *
     * PUBLIC API: bildirim erişimiyle `MediaSessionManager.getActiveSessions`
     * + `MediaController.getPlaybackState()`. (Yol A zaten bildirim erişimi
     * ister; erişim yoksa SecurityException → false → chirp davranışı.)
     */
    private fun foreignPlayingNow(): Boolean {
        return try {
            val cn = ComponentName(this, YankiNotificationListener::class.java)
            sessionManager()?.getActiveSessions(cn)?.any { c ->
                c.packageName != packageName &&
                    c.playbackState?.state == PlaybackState.STATE_PLAYING
            } ?: false
        } catch (e: Exception) {
            Log.w(TAG, "foreignPlayingNow: ${e.message}")
            false
        }
    }

    private fun evalInitialPlayback() {
        foreignPlaying = foreignPlayingNow()
        if (!foreignPlaying) maybeChirp()
    }

    private fun maybeChirp() {
        if (!sessionActive) return
        val now = SystemClock.elapsedRealtime()
        if (now - chirpedAt < CHIRP_MIN_INTERVAL_MS) return
        chirpedAt = now
        try {
            val bytes = 8000 * 2 / 10   // 100 ms, 8 kHz mono PCM16 = sıfır (sessiz)
            val track = AudioTrack.Builder()
                .setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                        .build(),
                )
                .setAudioFormat(
                    AudioFormat.Builder()
                        .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                        .setSampleRate(8000)
                        .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                        .build(),
                )
                .setTransferMode(AudioTrack.MODE_STATIC)
                .setBufferSizeInBytes(bytes)
                .build()
            track.write(ByteArray(bytes), 0, bytes)
            track.play()
            worker.postDelayed({ runCatching { track.stop(); track.release() } }, 150)
            Log.d(TAG, "chirp gönderildi (tuş session'ı)")
        } catch (e: Exception) {
            Log.w(TAG, "chirp hatası: ${e.message}")
        }
    }

    /**
     * Yol A iletilmesi gereken olayı yabancı session'a yollar
     * (getActiveSessions + MediaController.dispatchMediaButtonEvent —
     * bildirim erişimi bunu yetkilendirir, ek izin gerekmez).
     */
    private fun forwardToPlayer(ev: KeyEvent): Boolean {
        if (!sessionActive) return false
        val sm = sessionManager() ?: return false
        val target = try {
            sm.getActiveSessions(
                ComponentName(this, YankiNotificationListener::class.java),
            ).firstOrNull {
                it.packageName != packageName
            }
        } catch (e: Exception) {
            Log.w(TAG, "yabancı session okunamadı: ${e.message}")
            worker.post { ensurePath() }   // erişim kayboldysa yolu yeniden hizala
            return false
        }
        if (target == null) {
            // Dinleyen yok: olay düşer (dürüst log).
            Log.d(TAG, "iletim hedefi yok, olay düşürüldü: ${keyName(ev.keyCode)}")
            return false
        }
        return try {
            target.dispatchMediaButtonEvent(ev)
            true
        } catch (e: Exception) {
            Log.w(TAG, "iletim hatası: ${e.message}")
            false
        }
    }

    /* ================================================================ */
    /* tuş durum makinesi — her iki yol ortak                             */
    /* ================================================================ */

    /**
     * Tetik eşleşmesi: tetik orta tuş ailesinden biriyse (varsayılan 85
     * dahil) ailenin tüm üyeleri sayımlara girer — kulaklığın duruma göre
     * 126/127/79 göndermesi üçlü basışı bozmasın.
     */
    private fun matchesTrigger(code: Int): Boolean =
        code == triggerKeyCode || (triggerKeyCode in MIDDLE_KEYS && code in MIDDLE_KEYS)

    private fun handleKey(ev: KeyEvent, path: String): Boolean {
        val primary = if (listenerRegistered && !listenerPassOnly) path == PATH_LISTENER
        else path == PATH_SESSION

        // 1) Yeniden gönderim / yankı koruması — kendi komutumuz (play/pause
        //    vb.) ve pencere sonunda yeniden gönderilen basışlar sayıma
        //    girmesin. Dinleyici yolunda kayıt SİLİNMEZ: olay normal akışa
        //    düşer, session kopyası geldiğinde silinip çalara iletilir.
        val rkey = "${ev.keyCode}:${ev.action}:${ev.eventTime}"
        if (rkey in pendingResend) {
            if (path == PATH_LISTENER) return false
            pendingResend.remove(rkey)
            return forwardToPlayer(ev).let { true }
        }

        // 2) Sondaj anahtarı — her zaman tüket, hiçbir çalara gitmesin
        if (path == PATH_LISTENER && probe.claims(ev.keyCode, ev.eventTime)) return true

        // 3) Kapalı / yakalama modu: olayı kaydet, akışa bırak
        if (!enabled || capture) {
            // captureState yalnız teşhis üretir; geçiş (pass) değişmez.
            val state = captureState(ev)
            if (primary) logEvent(ev, state)
            return pass(ev, path)
        }

        // 5) Tetik dışı tuşlar: orta tuş ailesi değilse akışa bırak.
        //    Üçlü sayım yarıda kesildiyse tutulan basışlar gerçek çalara
        //    gitmeli (hold jestinde basılı tutma sürdüğü için dokunulmaz).
        if (!matchesTrigger(ev.keyCode)) {
            if (pressCount > 0 && holdMs == 0L) {
                cancelExpiry()
                flushBuffered()
            }
            if (primary) logEvent(ev, "pass")
            return pass(ev, path)
        }

        // 6) Tetik tuşu (orta tuş ailesi): pencere içinde basış say
        when (ev.action) {
            KeyEvent.ACTION_DOWN -> {
                if (ev.repeatCount > 0) {
                    // tetiklendi ama tuş hâlâ basılı: tekrarları tüket
                    if (upAfter == UP_CONSUME) {
                        if (primary) logEvent(ev, "match")
                        return true
                    }
                    // basılı tutma tekrarı: bu basış zaten tutuluyorsa tüket
                    if (pressCount > 0) {
                        buffered.add(ev)
                        if (primary) logEvent(ev, "count $pressCount/$taps")
                        return true
                    }
                    if (primary) logEvent(ev, "pass")
                    return pass(ev, path)
                }
                if (upAfter == UP_CONSUME) upAfter = UP_NONE
                if (holdMs > 0) {
                    // JEST: basılı tutma — eşik dolunca tetikle; kısa basış
                    // normal akışa (müzik tuşu) bırakılır.
                    cancelExpiry()
                    buffered.add(ev)
                    pressCount = 1
                    val r = Runnable {
                        holdFire = null
                        buffered.clear()
                        pressCount = 0
                        upAfter = UP_CONSUME // tamamlayan UP + tekrarlar tüketilir
                        if (primary) logEvent(ev, "match")
                        fireMatch(ev)
                    }
                    holdFire = r
                    worker.postDelayed(r, holdMs)
                    if (primary) logEvent(ev, "hold")
                    return true
                }
                buffered.add(ev)
                pressCount++
                if (pressCount >= taps) {
                    cancelExpiry()
                    buffered.clear()
                    pressCount = 0
                    upAfter = UP_CONSUME   // tamamlayan basışın UP'ı da tüket
                    if (primary) logEvent(ev, "match")
                    fireMatch(ev)
                    return true
                }
                armExpiry()
                if (primary) logEvent(ev, "count $pressCount/$taps")
                return true
            }
            KeyEvent.ACTION_UP -> {
                if (holdMs > 0) {
                    holdFire?.let { worker.removeCallbacks(it) }
                    holdFire = null
                    if (upAfter == UP_CONSUME) {
                        // basılı tutma tetiklendi → UP tüketilir
                        upAfter = UP_NONE
                        if (primary) logEvent(ev, "match")
                        return true
                    }
                    if (pressCount > 0) {
                        // eşik dolmadan bırakıldı → kısa basış normal akışa
                        buffered.add(ev)
                        if (primary) logEvent(ev, "forward")
                        flushBuffered()
                        return true
                    }
                    if (primary) logEvent(ev, "pass")
                    return pass(ev, path)
                }
                when (upAfter) {
                    UP_CONSUME -> {
                        upAfter = UP_NONE
                        if (primary) logEvent(ev, "match")
                        return true
                    }
                    UP_PASS -> {
                        upAfter = UP_NONE
                        if (primary) logEvent(ev, "forward")
                        return pass(ev, path)
                    }
                }
                if (pressCount > 0) {
                    buffered.add(ev)
                    if (primary) logEvent(ev, "count $pressCount/$taps")
                    return true
                }
                // serbest UP (servis ortada başladı vs.) → akışa
                if (primary) logEvent(ev, "pass")
                return pass(ev, path)
            }
        }
        if (primary) logEvent(ev, "pass")
        return pass(ev, path)
    }

    /** Yol B: `false` = sistem iletir. Yol A: iletim + `true` (düşürme yok). */
    private fun pass(ev: KeyEvent, path: String): Boolean {
        if (path == PATH_LISTENER) return false
        forwardToPlayer(ev)
        return true
    }

    private fun armExpiry() {
        cancelExpiry()
        val r = Runnable { onWindowExpired() }
        expiry = r
        worker.postDelayed(r, windowMs)
    }

    private fun cancelExpiry() {
        expiry?.let { worker.removeCallbacks(it) }
        expiry = null
    }

    /**
     * `pendingResend` anahtarları ("keyCode:action:eventTime") yalnız
     * yankı geri geldiğinde silinir; session kopyası hiç gelmezse (bildirim
     * erişimi yok) birikirler. 10 sn'den eski anahtar artık hiçbir yankı
     * getiremez — güvenle atılır (sınır: 64'e kadar bekletilir).
     */
    private fun purgePendingResend() {
        if (pendingResend.size <= 64) return
        val now = SystemClock.uptimeMillis()
        pendingResend.removeAll { k ->
            val et = k.substringAfterLast(':').toLongOrNull()
            et == null || now - et > 10_000L
        }
    }

    /**
     * Pencere doldu, eşleşme yok: tutulan basışlar gerçek çalara gitmeli.
     *  - Temel yol (session) varsa: doğrudan yabancı session'a ilet.
     *  - Yoksa: olayları yeniden gönder; sistem bize geri sorar, biz
     *    `false` deyince normal akışa (çalara) düşer — pendingResend
     *    ikinci kez işlenmesini engeller.
     */
    private fun onWindowExpired() {
        expiry = null
        flushBuffered()
    }

    /**
     * Buffer'daki basışları gerçek çalara iletir — pencere dolduğunda VE
     * basılı tutma jestinde eşik dolmadan bırakıldığında çağrılır.
     *  - Temel yol (session) varsa: doğrudan yabancı session'a ilet.
     *  - Yoksa: olayları yeniden gönder; sistem bize geri sorar, biz
     *    `false` deyince normal akışa (çalara) düşer — pendingResend
     *    ikinci kez işlenmesini engeller.
     */
    private fun flushBuffered() {
        val events = buffered.toList()
        buffered.clear()
        pressCount = 0
        val lastWasDown = events.lastOrNull()?.action == KeyEvent.ACTION_DOWN
        upAfter = if (lastWasDown) UP_PASS else UP_NONE

        purgePendingResend()
        val sessionForwarding = sessionActive
        for (e in events) {
            if (sessionForwarding) {
                forwardToPlayer(e)
            } else {
                pendingResend.add("${e.keyCode}:${e.action}:${e.eventTime}")
                runCatching { audioManager.dispatchMediaKeyEvent(e) }
            }
        }
        if (events.isNotEmpty()) {
            Log.d(TAG, "tampon iletildi (eşleşme yok): ${events.size} olay")
        }
    }

    private fun fireMatch(ev: KeyEvent) = fireMatchCode(ev.keyCode, "tuş")

    private fun fireMatchCode(keyCode: Int, via: String) {
        // Yanıt bu mesajın içinde geri gider; emit ondan sonra çalışsın.
        worker.post {
            lastTriggerAt = System.currentTimeMillis()
            var jsDelivered = false
            appendRecord(JSONObject().apply {
                put("type", "trigger")
                put("at", lastTriggerAt)
                put("clock", timeFmt.format(Date(lastTriggerAt)))
                put("keyCode", keyCode)
                put("keyName", keyName(keyCode))
                put("via", via)   // "tuş" (medya tuşu) | "combo" (ses yukarı-aşağı)
                put("js", pushTrigger(keyCode).also { jsDelivered = it })
            })
            // Dürüst kalibrasyon kaydı: eşleşme oluştu ama bridge'e
            // ulaşmadıysa (uygulama süreci ölü) logcat bunu da söylesin.
            Log.i(
                TAG,
                "tetik eşleşti (via=$via) → JS " +
                    (if (jsDelivered) "gönderildi"
                    else "GÖNDERİLEMEDİ (js:false — uygulama kapalı olabilir)"),
            )
            writeHeartbeat()
        }
    }

    /* ================================================================ */
    /* ses basamağı kombosu (yukarı→aşağı) — VOLUME_CHANGED_ACTION      */
    /* ================================================================ */

    /**
     * Kulaklığın kısa ses tuşları KeyEvent üretmez (AVRCP mutlak ses), ama
     * her basış AudioService'de `STREAM_MUSIC` adımı yayınlar. Kombodur:
     * yukarı adım → kol; pencere içinde aşağı adım → tetik (net ses 0).
     * Kurallar `lib/volume-combo.ts` ile birebir senkron; testleri
     * `scripts/volume-combo.test.ts` kilitler.
     */
    private val volumeReceiver = object : android.content.BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action != "android.media.VOLUME_CHANGED_ACTION") return
            if (intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_TYPE", -1) !=
                AudioManager.STREAM_MUSIC
            ) return
            val nv = intent.getIntExtra("android.media.EXTRA_VOLUME_STREAM_VALUE", -1)
            val ov = intent.getIntExtra("android.media.EXTRA_PREV_VOLUME_STREAM_VALUE", -1)
            if (nv < 0 || ov < 0) return
            worker.post { onVolumeStep(ov, nv) }
        }
    }

    private fun registerVolumeReceiver() {
        try {
            val filter = android.content.IntentFilter("android.media.VOLUME_CHANGED_ACTION")
            // targetSdk 34+: bayrak zorunlu. Yayın sistem UID'inden
            // (AudioService/system_server) geliyor → NOT_EXPORTED'a ulaşır.
            if (Build.VERSION.SDK_INT >= 34) {
                registerReceiver(volumeReceiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                registerReceiver(volumeReceiver, filter)
            }
            Log.i(TAG, "ses kombosu dinleyicisi kayıtlı (VOLUME_CHANGED_ACTION)")
        } catch (e: Exception) {
            Log.w(TAG, "ses dinleyici kayıt hatası: ${e.message}")
        }
    }

    /** STREAM_MUSIC adımı — worker. Kurallar lib/volume-combo.ts ile senkron. */
    private fun onVolumeStep(ov: Int, nv: Int) {
        val now = System.currentTimeMillis()
        volEvents++ // teşhis: yayın yolu canlı mı (yapılandırmadan bağımsız)
        val window = comboMs
        if (window <= 0L || !enabled || capture) return
        if (nv == ov) return
        if (ov == comboLastOld && nv == comboLastNew && now - comboLastAt < 150L) return
        comboLastOld = ov
        comboLastNew = nv
        comboLastAt = now
        if (now < comboCooldownUntil) return
        val up = nv > ov
        val armed = comboArmedAt
        if (armed == null) {
            if (!up) return
            comboArmedAt = now
            Log.i(TAG, "ses kombosu: yukarı ($ov→$nv) · kol kuruldu")
            return
        }
        if (now - armed > window) {
            // Pencere doldu: yukarı yeniden kurar, aşağı kolu bırakır.
            comboArmedAt = if (up) now else null
            Log.i(
                TAG,
                "ses kombosu: pencere doldu · " + if (up) "yeni kol ($ov→$nv)" else "bırak ($ov→$nv)",
            )
            return
        }
        if (up) {
            // Pencere içinde ikinci yukarı → sıkı sıra bozuldu (rampa koruması).
            comboArmedAt = null
            Log.i(TAG, "ses kombosu: ara adım yukarı · kol sıfır ($ov→$nv)")
            return
        }
        // aşağı, pencere içinde → TETİK
        comboArmedAt = null
        comboCooldownUntil = now + 1000L
        lastComboAt = now
        Log.i(TAG, "ses kombosu: yukarı→aşağı TETİK ($ov→$nv, ${now - armed} ms)")
        fireMatchCode(triggerKeyCode, "combo")
        writeHeartbeat()
    }

    /** JS varsa olayı gönderir; yoksa false (kayıt `js:false` olarak kalır). */
    private fun pushTrigger(keyCode: Int): Boolean {
        return try {
            val host = (application as? ReactApplication)?.reactNativeHost ?: return false
            val ctx = host.reactInstanceManager?.currentReactContext ?: return false
            if (!ctx.hasActiveReactInstance()) return false
            val map = Arguments.createMap().apply {
                putBoolean("matched", true)
                putInt("keyCode", keyCode)
                putString("keyName", keyName(keyCode))
                putDouble("at", System.currentTimeMillis().toDouble())
            }
            // RN 0.76: ReactContext.emitDeviceEvent kendi
            // RCTDeviceEventEmitter arayüzünü kullanır (köprü modu dâhil).
            ctx.emitDeviceEvent(EVENT_NAME, map)
            true
        } catch (e: Exception) {
            Log.w(TAG, "JS gönderilemedi: ${e.message}")
            false
        }
    }

    /* ================================================================ */
    /* dosyalar (köprü)                                                  */
    /* ================================================================ */

    private fun keymapFile() = File(filesDir, KEYMAP_FILE)
    private fun eventsFile() = File(filesDir, EVENTS_FILE)
    private fun serviceFile() = File(filesDir, SERVICE_FILE)
    private fun mediaCmdFile() = File(filesDir, MEDIA_CMD_FILE)

    /** Varsayılanlar JS tarafındaki `lib/keymap.ts` ile senkron tutulur. */
    private fun loadConfig() {
        try {
            val f = keymapFile()
            if (!f.exists()) {
                f.writeText(JSONObject().apply {
                    put("version", 1)
                    put("enabled", true)
                    put("capture", false)
                    put("trigger", JSONObject().apply {
                        put("keyCode", KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
                        put("name", "PLAY_PAUSE")
                    put("pattern", "triple")
                    put("taps", 3)
                    put("windowMs", 700)
                    put("comboMs", 0)
                })
                    put("updatedAt", 0)
                }.toString())
                return   // kendi yazımız observer'ı tetikler; tekrar okunur
            }
            val o = JSONObject(f.readText())
            enabled = o.optBoolean("enabled", true)
            capture = o.optBoolean("capture", false)
            val t = o.optJSONObject("trigger")
            triggerKeyCode = t?.optInt("keyCode", KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
                ?: KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE
            taps = (t?.optInt("taps", 3) ?: 3).coerceIn(1, 5)
            windowMs = (t?.optLong("windowMs", 700L) ?: 700L).coerceIn(300L, 3000L)
            holdMs = (t?.optLong("holdMs", 0L) ?: 0L).coerceIn(0L, 3000L)
            comboMs = (t?.optLong("comboMs", 0L) ?: 0L).coerceIn(0L, 3000L)
            // yapılandırma yeniden yüklendi → bekleyen basılı tutma zamanlayıcısını iptal et
            holdFire?.let { worker.removeCallbacks(it) }
            holdFire = null
            // yakalama teşhis sayacı da sıfırlansın (pencere yeni kuralla açılır)
            capCount = 0
            capLastDownAt = 0L
            // ses kombosu hafızası da yeni kuralla sıfırlansın
            comboArmedAt = null
            comboCooldownUntil = 0L
            Log.i(
                TAG,
                "keymap: enabled=$enabled capture=$capture key=$triggerKeyCode " +
                    "taps=$taps window=${windowMs}ms hold=${holdMs}ms combo=${comboMs}ms",
            )
        } catch (e: Exception) {
            Log.w(TAG, "keymap okunamadı, varsayılanlar: ${e.message}")
            enabled = true; capture = false
            triggerKeyCode = KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE; taps = 3; windowMs = 700L
            holdMs = 0L
            comboMs = 0L
        }
    }

    private var keymapObserver: android.os.FileObserver? = null

    private fun watchKeymap() {
        try {
            val f = keymapFile()
            keymapObserver = object : android.os.FileObserver(f, android.os.FileObserver.CLOSE_WRITE) {
                override fun onEvent(event: Int, path: String?) {
                    worker.post {
                        loadConfig()
                        ensurePath()
                        writeHeartbeat()
                    }
                }
            }.also { it.startWatching() }
        } catch (e: Exception) {
            Log.w(TAG, "FileObserver başlatılamadı: ${e.message}")
        }
        // medya komutu köprüsü: JS yazar → biz uygularız (oynat/durdur/ses…)
        try {
            val mc = mediaCmdFile()
            if (!mc.exists()) mc.writeText("{}")
            mediaCmdObserver = object : android.os.FileObserver(mc, android.os.FileObserver.CLOSE_WRITE) {
                override fun onEvent(event: Int, path: String?) {
                    worker.post { runMediaCmd() }
                }
            }.also { it.startWatching() }
        } catch (e: Exception) {
            Log.w(TAG, "media-cmd FileObserver başlatılamadı: ${e.message}")
        }
    }

    private fun remindersFile() = File(filesDir, REMINDERS_FILE)
    private fun reminderStateFile() = File(filesDir, REMINDER_STATE_FILE)
    private fun reminderActionsFile() = File(filesDir, REMINDER_ACTIONS_FILE)
    private fun reminderActionsAckFile() = File(filesDir, "yanki-reminder-actions-ack.json")

    private fun watchReminders() {
        try {
            val f = remindersFile()
            if (!f.exists()) f.writeText("{\"version\":1,\"voiceEnabled\":false,\"reminders\":[]}")
            reminderObserver = object : android.os.FileObserver(f, android.os.FileObserver.CLOSE_WRITE) {
                override fun onEvent(event: Int, path: String?) {
                    worker.post { scheduleNextReminderCheck() }
                }
            }.also { it.startWatching() }
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı FileObserver başlatılamadı: ${e.message}")
        }
    }

    private fun startReminderTicker() {
        scheduleNextReminderCheck()
    }

    /** Sleep until the next due reminder instead of polling every second. */
    private fun scheduleNextReminderCheck() {
        reminderTicker?.let(worker::removeCallbacks)
        reminderTicker = null
        cancelNativeReminderAlarm()
        if (activeReminderId != null) return
        try {
            val file = remindersFile()
            if (!file.exists()) return
            val root = JSONObject(file.readText())
            if (!root.optBoolean("voiceEnabled", false)) return
            val reminders = root.optJSONArray("reminders") ?: return
            val stateFile = reminderStateFile()
            val state = if (stateFile.exists()) JSONObject(stateFile.readText()) else JSONObject()
            var nextDueAt = Long.MAX_VALUE
            for (i in 0 until reminders.length()) {
                val item = reminders.optJSONObject(i) ?: continue
                if (item.optBoolean("done", false)) continue
                val id = item.optString("id", "")
                val dueAt = item.optLong("dueAt", Long.MAX_VALUE)
                if (id.isBlank()) continue
                val lastPrompted = state.optJSONObject(id)?.optLong("lastPromptedDueAt", 0L) ?: 0L
                if (lastPrompted < dueAt && dueAt < nextDueAt) nextDueAt = dueAt
            }
            if (nextDueAt == Long.MAX_VALUE) return
            scheduleNativeReminderAlarm(nextDueAt)
            val delay = (nextDueAt - System.currentTimeMillis()).coerceAtLeast(0L)
            val timer = Runnable {
                reminderTicker = null
                processDueReminder()
                scheduleNextReminderCheck()
            }
            reminderTicker = timer
            worker.postDelayed(timer, delay)
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı zamanlayıcısı kurulamadı: ${e.message}")
        }
    }

    private fun reminderAlarmPendingIntent(): PendingIntent {
        val intent = Intent(this, YankiReminderAlarmReceiver::class.java).apply {
            action = ACTION_REMINDER_ALARM
        }
        return PendingIntent.getBroadcast(
            this,
            7_302,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
    }

    private fun cancelNativeReminderAlarm() {
        try {
            val alarm = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
            alarm.cancel(reminderAlarmPendingIntent())
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı alarmı iptal edilemedi: ${e.message}")
        }
    }

    private fun scheduleNativeReminderAlarm(dueAt: Long) {
        try {
            val alarm = getSystemService(Context.ALARM_SERVICE) as android.app.AlarmManager
            val pending = reminderAlarmPendingIntent()
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                try {
                    alarm.setExactAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, dueAt, pending)
                } catch (security: SecurityException) {
                    // Exact alarm access is optional; retain a doze-aware inexact fallback.
                    Log.w(TAG, "exact alarm izni yok, yaklaşık alarm kuruluyor: ${security.message}")
                    alarm.setAndAllowWhileIdle(android.app.AlarmManager.RTC_WAKEUP, dueAt, pending)
                }
            } else {
                alarm.setExact(android.app.AlarmManager.RTC_WAKEUP, dueAt, pending)
            }
        } catch (e: Exception) {
            Log.w(TAG, "native hatırlatıcı alarmı kurulamadı: ${e.message}")
        }
    }

    /** Native queue is scheduled by the already-running visible microphone FGS. */
    private fun processDueReminder() {
        if (activeReminderId != null) return
        try {
            val queueFile = remindersFile()
            if (!queueFile.exists()) return
            val root = JSONObject(queueFile.readText())
            if (!root.optBoolean("voiceEnabled", false)) return
            val reminders = root.optJSONArray("reminders") ?: return
            val stateFile = reminderStateFile()
            val state = if (stateFile.exists()) JSONObject(stateFile.readText()) else JSONObject()
            val now = System.currentTimeMillis()
            for (i in 0 until reminders.length()) {
                val item = reminders.optJSONObject(i) ?: continue
                if (item.optBoolean("done", false)) continue
                val id = item.optString("id", "")
                val dueAt = item.optLong("dueAt", Long.MAX_VALUE)
                val text = item.optString("text", "").trim()
                if (id.isBlank() || text.isBlank() || dueAt > now) continue
                val status = state.optJSONObject(id) ?: JSONObject()
                if (status.optLong("lastPromptedDueAt", 0L) >= dueAt) continue

                // Persist before speaking so a service restart cannot replay an
                // already-delivered reminder. A snooze has a later dueAt.
                status.put("lastPromptedDueAt", dueAt)
                state.put(id, status)
                writeFileAtomic(stateFile, state.toString())
                if (!privateOutput()) {
                    if (item.optString("notificationId").isBlank()) showSnoozedReminderNotification(id, text)
                    continue
                }
                activeReminderId = id
                if (status.optInt("snoozeCount", 0) > 0 && item.optString("notificationId").isBlank()) {
                    showSnoozedReminderNotification(id, text)
                }
                Log.i(TAG, "sesli hatırlatıcı başlıyor: $id · due=$dueAt")
                mainHandler.post {
                    reminderVoice?.start(text, { transcript ->
                        worker.post { handleReminderAction(id, transcript) }
                    }, {
                        worker.post { finishReminderTurn(id) }
                    }) ?: worker.post { finishReminderTurn(id) }
                }
                return
            }
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı kuyruğu okunamadı: ${e.message}")
        }
    }

    private fun finishReminderTurn(id: String) {
        if (activeReminderId != id) return
        activeReminderId = null
        reminderVoiceStatus = null
        updateNotification()
        processDueReminder()
        scheduleNextReminderCheck()
    }

    private fun handleReminderAction(id: String, transcript: String) {
        if (activeReminderId != id) return
        val reply = normalizeReminderReply(transcript)
        when {
            reply.isBlank() -> Log.i(TAG, "hatırlatıcı yanıtı alınmadı: $id")
            isReminderSnooze(reply) -> {
                val minutes = Regex("(\\d+)\\s*(dakika|dk)").find(reply)?.groupValues?.getOrNull(1)?.toLongOrNull()
                    ?: mapOf("bir" to 1L, "iki" to 2L, "uc" to 3L, "bes" to 5L, "on" to 10L, "yirmi" to 20L, "otuz" to 30L)[Regex("\\b(bir|iki|uc|bes|on|yirmi|otuz)\\s*(dakika|dk)").find(reply)?.groupValues?.getOrNull(1)]
                val delay = (minutes ?: 10L).coerceIn(1L, 1440L)
                val newDueAt = System.currentTimeMillis() + delay * 60_000L
                updateNativeReminderDueAt(id, newDueAt)
                updateReminderState(id) { it.put("snoozeCount", it.optInt("snoozeCount", 0) + 1) }
                appendReminderAction(id, "snooze", newDueAt, transcript)
                Log.i(TAG, "hatırlatıcı $delay dk ertelendi: $id")
            }
            isReminderDone(reply) -> {
                appendReminderAction(id, "done", null, transcript)
                Log.i(TAG, "hatırlatıcı sesli tamamlandı: $id")
            }
            else -> Log.i(TAG, "hatırlatıcı yanıtı anlaşılamadı: $id · ${transcript.take(80)}")
        }
    }

    private fun normalizeReminderReply(text: String): String = java.text.Normalizer
        .normalize(text.lowercase(Locale("tr", "TR")), java.text.Normalizer.Form.NFD)
        .replace("\\p{Mn}+".toRegex(), "")
        .replace("ı", "i")
        .replace(Regex("[^a-z0-9 ]"), " ")
        .replace(Regex("\\s+"), " ")
        .trim()

    private fun isReminderSnooze(reply: String): Boolean = YankiReminderVoice.isSnoozeReply(reply)

    private fun isReminderDone(reply: String): Boolean = YankiReminderVoice.isDoneReply(reply)

    private fun updateNativeReminderDueAt(id: String, dueAt: Long) {
        try {
            val file = remindersFile()
            val root = JSONObject(file.readText())
            val items = root.optJSONArray("reminders") ?: return
            for (i in 0 until items.length()) {
                val item = items.optJSONObject(i) ?: continue
                if (item.optString("id") == id) { item.put("dueAt", dueAt); item.remove("notificationId") }
            }
            root.put("updatedAt", System.currentTimeMillis())
            writeFileAtomic(file, root.toString())
        } catch (e: Exception) {
            Log.w(TAG, "native erteleme kuyruğu güncellenemedi: ${e.message}")
        }
    }

    private fun updateReminderState(id: String, update: (JSONObject) -> Unit) {
        try {
            val file = reminderStateFile()
            val state = if (file.exists()) JSONObject(file.readText()) else JSONObject()
            val entry = state.optJSONObject(id) ?: JSONObject()
            update(entry)
            state.put(id, entry)
            writeFileAtomic(file, state.toString())
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı durumu yazılamadı: ${e.message}")
        }
    }

    private fun appendReminderAction(id: String, action: String, dueAt: Long?, transcript: String?) {
        try {
            val file = reminderActionsFile()
            val root = if (file.exists()) JSONObject(file.readText()) else JSONObject()
            val existing = root.optJSONArray("actions") ?: org.json.JSONArray()
            val acknowledged = try {
                val ackFile = reminderActionsAckFile()
                val ack = if (ackFile.exists()) JSONObject(ackFile.readText()).optJSONArray("ids") else null
                (0 until (ack?.length() ?: 0)).mapNotNull { index -> ack?.optString(index) }.toSet()
            } catch (_: Exception) { emptySet<String>() }
            val actions = org.json.JSONArray()
            for (i in 0 until existing.length()) {
                val previous = existing.optJSONObject(i) ?: continue
                if (previous.optString("id") !in acknowledged) actions.put(previous)
            }
            val item = JSONObject()
                .put("id", "${System.currentTimeMillis()}-${id.hashCode()}-${java.util.UUID.randomUUID()}")
                .put("reminderId", id)
                .put("action", action)
                .put("at", System.currentTimeMillis())
            if (dueAt != null) item.put("dueAt", dueAt)
            if (!transcript.isNullOrBlank()) item.put("transcript", transcript.take(120))
            actions.put(item)
            root.put("version", 1)
            root.put("actions", actions)
            writeFileAtomic(file, root.toString())
        } catch (e: Exception) {
            Log.w(TAG, "hatırlatıcı yanıtı kaydedilemedi: ${e.message}")
        }
    }

    private fun showSnoozedReminderNotification(id: String, text: String) {
        try {
            val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                manager.createNotificationChannel(
                    NotificationChannel("yanki-reminders", "Hatırlatıcılar", NotificationManager.IMPORTANCE_HIGH).apply {
                        lockscreenVisibility = Notification.VISIBILITY_PRIVATE
                    },
                )
            }
            val open = PendingIntent.getActivity(
                this, id.hashCode(), Intent(this, MainActivity::class.java),
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            @Suppress("DEPRECATION")
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(this, "yanki-reminders") else Notification.Builder(this)
            manager.notify(
                40_000 + kotlin.math.abs(id.hashCode() % 20_000),
                builder.setSmallIcon(R.drawable.notification_icon)
                    .setContentTitle("🔔 Yankı hatırlatıyor")
                    .setContentText(text)
                    .setContentIntent(open)
                    .setAutoCancel(true)
                    .setVisibility(Notification.VISIBILITY_PRIVATE)
                    .setCategory(Notification.CATEGORY_REMINDER)
                    .build(),
            )
        } catch (e: Exception) {
            Log.w(TAG, "ertelenmiş hatırlatıcı bildirimi gösterilemedi: ${e.message}")
        }
    }

    private var mediaCmdObserver: android.os.FileObserver? = null
    private var lastMediaCmdId: String? = null // worker thread only; observer duplicate guard

    /**
     * `media-cmd.json` köprüsü: `{id, kind, pct?, op?, at}` → sistem medya
     * tuşu veya müzik sesi. JS her komutu sırayla gönderir ve bu servis
     * `media-cmd-ack.json` ile onaylayana kadar bekler; böylece ardışık
     * yazmaların FileObserver kuyruğunda ezilmesi veya aynı olayın iki kez
     * uygulanması önlenir. Worker üzerinde çalışır.
     */
    private fun runMediaCmd() {
        try {
            val f = mediaCmdFile()
            if (!f.exists()) return
            val o = JSONObject(f.readText())
            val id = o.optString("id", "")
            if (id.isBlank() || id == lastMediaCmdId) return
            val kind = o.optString("kind", "")
            when (kind) {
                "play" -> dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PLAY)
                "pause" -> dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PAUSE)
                "toggle" -> dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
                "next" -> dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)
                "prev" -> dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)
                "volume" -> runVolumeCmd(o)
                "beep" -> playBeep(o.optString("tone", "open"))
                else -> return
            }
            lastMediaCmdId = id
            writeFileAtomic(
                File(filesDir, MEDIA_CMD_ACK_FILE),
                JSONObject().put("id", id).put("at", System.currentTimeMillis()).toString(),
            )
            Log.i(TAG, "medya komutu uygulandı ve onaylandı: $kind ($id)")
            writeHeartbeat()
        } catch (e: Exception) {
            Log.w(TAG, "medya komutu okunamadı: ${e.message}")
        }
    }

    /**
     * Sesli oturum durumu tonu — TTS'den bağımsızdır. Tek kısa bip = dinleme
     * başladı; iki kısa bip = dinleme kapandı. STREAM_MUSIC kulaklıkta duyulur.
     */
    private fun playBeep(tone: String = "open") {
        try {
            val tg = android.media.ToneGenerator(AudioManager.STREAM_MUSIC, 70)
            tg.startTone(android.media.ToneGenerator.TONE_PROP_BEEP, 100)
            if (tone == "closed") {
                worker.postDelayed({
                    runCatching { tg.startTone(android.media.ToneGenerator.TONE_PROP_BEEP, 100) }
                }, 170)
            }
            worker.postDelayed({ runCatching { tg.release() } }, 500)
        } catch (e: Exception) {
            Log.w(TAG, "bip çalınamadı: ${e.message}")
        }
    }

    /** DOWN+UP çifti — `AudioManager` bunu sistem medya oturumuna iletir. */
    private fun dispatchMediaKey(code: Int) {
        val t = SystemClock.uptimeMillis()
        // Yankı koruması: sistem bu olayı bize geri gönderirse (dinleyici
        // ya da session) adım 1 yakalar, sayaç artmaz, çalara iletilir.
        purgePendingResend()
        pendingResend.add("$code:${KeyEvent.ACTION_DOWN}:$t")
        pendingResend.add("$code:${KeyEvent.ACTION_UP}:${t + 1}")
        runCatching {
            audioManager.dispatchMediaKeyEvent(
                KeyEvent(t, t, KeyEvent.ACTION_DOWN, code, 0),
            )
            audioManager.dispatchMediaKeyEvent(
                KeyEvent(t + 1, t + 1, KeyEvent.ACTION_UP, code, 0),
            )
        }
    }

    private fun runVolumeCmd(o: JSONObject) {
        val op = o.optString("op", "")
        val pct = o.optInt("pct", 10).coerceIn(1, 100)
        val stream = AudioManager.STREAM_MUSIC
        val max = audioManager.getStreamMaxVolume(stream)
        if (max <= 0) return
        if (op == "mute") {
            audioManager.adjustStreamVolume(stream, AudioManager.ADJUST_MUTE, 0)
            return
        }
        if (op == "up" || op == "set") {
            runCatching { audioManager.adjustStreamVolume(stream, AudioManager.ADJUST_UNMUTE, 0) }
        }
        val cur = audioManager.getStreamVolume(stream)
        val delta = maxOf(1, Math.round(pct / 100f * max))
        val target = when (op) {
            "up" -> (cur + delta).coerceAtMost(max)
            "down" -> (cur - delta).coerceAtLeast(0)
            "set" -> Math.round(pct / 100f * max).coerceIn(0, max)
            else -> return
        }
        audioManager.setStreamVolume(stream, target, 0)
    }

    /** En yeni başta, MAX_EVENTS ile sınırlı. Yalnız worker yazar. */
    private fun appendRecord(rec: JSONObject) {
        try {
            val arr = try {
                JSONArray(eventsFile().takeIf { it.exists() }?.readText() ?: "[]")
            } catch (_: Exception) {
                JSONArray()
            }
            val out = JSONArray()
            out.put(rec)
            var i = 0
            while (i < arr.length() && out.length() < MAX_EVENTS) {
                out.put(arr.get(i))
                i++
            }
            writeFileAtomic(eventsFile(), out.toString())
        } catch (e: Exception) {
            Log.w(TAG, "olay dosyası hatası: ${e.message}")
        }
    }

    /**
     * Yakalama modu teşhis sayacı — GERÇEK makinenin ne sayacağını
     * gösterir (yalnız log/UI; hiçbir olay tüketilmez, `pass` değişmez).
     * Kurallar `handleKey` ile ayna: pencere son DOWN'dan `windowMs`,
     * pencere dışı DOWN sayımı 1'e düşürür, tetik-ailesi dışı tuş sayımı
     * sıfırlar. `holdMs > 0` jestinde süre `downTime`'dan okunur.
     */
    private fun captureState(ev: KeyEvent): String {
        if (!capture) return "disabled"
        val family = matchesTrigger(ev.keyCode)
        if (!family) {
            // Ayna: gerçek makine tetik-dışı olayla sayımı keser (hold modunda dokunulmaz).
            if (holdMs == 0L && capCount > 0) {
                capCount = 0
                capLastDownAt = 0L
            }
            return "capture"
        }
        if (holdMs > 0) {
            if (ev.action == KeyEvent.ACTION_UP) {
                val dur = (ev.eventTime - ev.downTime).coerceAtLeast(0L)
                return if (dur >= holdMs) "capture hold ${dur}ms match"
                else "capture hold ${dur}ms"
            }
            return "capture hold"
        }
        if (ev.action != KeyEvent.ACTION_DOWN || ev.repeatCount > 0) {
            // UP/tekrar: sayımda kalınıyorsa gerçek makinenin göstereceği sayayı yaz
            return if (capCount > 0) "capture $capCount/$taps" else "capture"
        }
        val t = ev.eventTime
        val prev = capLastDownAt
        val inWindow = prev != 0L && t - prev <= windowMs
        capCount = if (inWindow) capCount + 1 else 1
        capLastDownAt = t
        if (capCount >= taps) {
            capCount = 0   // capLastDownAt korunur: sonraki turun aralığı görünsün
            return "capture match $taps/$taps"
        }
        // Pencere dışı basış: aralık görünür olsun — "2 sn aralıkla tek tek"
        // ile "hızlı üçlü" anında ayrışır (kalibrasyon kararı buna bağlı).
        val gap = if (!inWindow && prev != 0L) " (önceki +${t - prev}ms)" else ""
        return "capture $capCount/$taps$gap"
    }

    private fun logEvent(ev: KeyEvent, state: String) {
        lastKeyAt = System.currentTimeMillis()
        val action = if (ev.action == KeyEvent.ACTION_DOWN) "down" else "up"
        // Logcat'e de düşür — kullanıcı `logcat -d -s YankiMediaService > dosya.txt`
        // ile tuş kalibrasyon kaydını dışarı alabilsin (kalibrasyon protokolü).
        Log.i(TAG, "tuş: ${keyName(ev.keyCode)} $action · $state · path=$path")
        appendRecord(JSONObject().apply {
            put("type", "key")
            put("at", lastKeyAt)
            put("clock", timeFmt.format(Date(lastKeyAt)))
            put("keyCode", ev.keyCode)
            put("keyName", keyName(ev.keyCode))
            put("action", action)
            put("repeat", ev.repeatCount)
            put("eventTime", ev.eventTime)
            put("path", path)
            put("state", state)   // pass | count N/M | hold | match | capture… | disabled | forward
        })
        writeHeartbeat()
    }

    private fun startHeartbeat() {
        val r = object : Runnable {
            override fun run() {
                ensurePath(retrySlot = true)   // izin/slot değişimleri + kalp atışı
                worker.postDelayed(this, HEARTBEAT_MS)
            }
        }
        worker.postDelayed(r, HEARTBEAT_MS)
        writeHeartbeat()
    }

    private fun writeHeartbeat() {
        try {
            val access = notificationListenerEnabled()
            if (access) foreignPlaying = foreignPlayingNow()
            val knownPlaying = if (access) foreignPlaying else if (audioManager.isMusicActive) null else false
            writeFileAtomic(serviceFile(), JSONObject().apply {
                put("v", 1)
                put("at", System.currentTimeMillis())
                put("pid", Process.myPid())
                put("path", path)
                put("granted", isListenerGranted())
                put("notificationAccess", access)
                put("slotOwned", slotOwned ?: JSONObject.NULL)
                put("enabled", enabled)
                put("capture", capture)
                // Yol A sınırı canlı görünsün: müzik çalarken tuşlar
                // müzik uygulamasına gider (chirp geri alana kadar).
                put("foreignPlaying", foreignPlaying)
                put("mediaPlaying", knownPlaying ?: JSONObject.NULL)
                put("audioRoute", outputRoute())
                put("privateOutput", privateOutput())
                put("lastKeyAt", lastKeyAt)
                put("lastTriggerAt", lastTriggerAt)
                put("lastComboAt", lastComboAt)
                put("volEvents", volEvents)
                put("error", lastError ?: JSONObject.NULL)
            }.toString())
        } catch (e: Exception) {
            Log.w(TAG, "kalp atışı yazılamadı: ${e.message}")
        }
    }

    /**
     * Ses ÇIKIŞ rotası tahmini — kalp atışa yazılır (JS teşhisi okur).
     * `GET_DEVICES_OUTPUTS` bağlı çıkışları listeler: Bluetooth varsa
     * bluetooth (A2DP/BLE kulaklık bağlanınca medya sesi oraya gider),
     * kablolu çıkış varsa wired, yoksa hoparlör. Bağlı ≠ etkin olabilir
     * (ör. hoparlördeyken BT açık) — teşhis için iyi bir approximasyon.
     */
    private fun outputRoute(): String {
        return try {
            val devices = audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS)
            when {
                devices.any {
                    it.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP ||
                        it.type == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET
                } -> "bluetooth"
                devices.any {
                    it.type == android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                        it.type == android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                        it.type == android.media.AudioDeviceInfo.TYPE_USB_HEADSET
                } -> "wired"
                else -> "speaker"
            }
        } catch (e: Exception) {
            "unknown"
        }
    }

    /** Only explicit private device types qualify; generic A2DP can also be a speaker. */
    private fun privateOutput(): Boolean {
        return try {
            audioManager.getDevices(AudioManager.GET_DEVICES_OUTPUTS).any { device ->
                device.type == android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET ||
                    device.type == android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES ||
                    device.type == android.media.AudioDeviceInfo.TYPE_USB_HEADSET ||
                    device.type == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET ||
                    (device.type == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP && looksPrivateBluetooth(device.productName?.toString().orEmpty()))
            }
        } catch (_: Exception) { false }
    }

    private fun looksPrivateBluetooth(name: String): Boolean {
        val lower = name.lowercase(Locale("tr", "TR"))
        if (Regex("speaker|hoparlor|hoparlör|soundbar|car |vehicle|araç|arac|tv|home").containsMatchIn(lower)) return false
        return Regex("headphone|headset|earbud|earphone|airpod|buds|kulaklik|kulaklık|wh-|wf-|jbl tune|soundcore|freebuds|beats|qc[0-9]").containsMatchIn(lower)
    }

    /** Küçük dosyalar: tmp'ye yaz → rename (JS okuması parçalı görmesin). */
    private fun writeFileAtomic(f: File, text: String) {
        try {
            val tmp = File(f.parentFile, f.name + ".tmp")
            tmp.writeText(text)
            if (!tmp.renameTo(f)) f.writeText(text)
        } catch (e: Exception) {
            Log.w(TAG, "dosya yazma hatası: ${e.message}")
        }
    }

    /* ================================================================ */
    /* bildirim                                                          */
    /* ================================================================ */

    private fun buildNotification(): Notification {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID, "Yankı servisi",
                NotificationManager.IMPORTANCE_LOW,
            ).apply { description = "Kulaklık tuşu yakalama servisi" }
            nm.createNotificationChannel(channel)
        }
        val open = PendingIntent.getActivity(
            this, 0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val voiceStatus = reminderVoiceStatus
        val (text, sub) = if (voiceStatus != null) {
            "Hatırlatıcı için sesli yanıt" to voiceStatus
        } else when {
            path == PATH_LISTENER -> "Kulaklık üçlü basışı bekleniyor" to "Gelişmiş yakalama"
            path == PATH_SESSION -> "Kulaklık üçlü basışı bekleniyor" to "Temel yakalama"
            else -> "Yakalama kapalı" to "Ayarlar → Tuş Atama"
        }
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(this, CHANNEL_ID)
        } else {
            Notification.Builder(this)
        }
        return builder
            .setSmallIcon(R.drawable.notification_icon)
            .setContentTitle("Yankı · $text")
            .setContentText(sub)
            .setContentIntent(open)
            .setOngoing(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .build()
    }

    private fun updateNotification() {
        try {
            val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.notify(NOTIF_ID, buildNotification())
        } catch (e: Exception) {
            Log.w(TAG, "bildirim güncellenemedi: ${e.message}")
        }
    }

    /* ================================================================ */
    /* yardımcılar                                                       */
    /* ================================================================ */

    private fun keyName(code: Int): String = when (code) {
        KeyEvent.KEYCODE_HEADSETHOOK -> "HEADSETHOOK"
        KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "PLAY_PAUSE"
        KeyEvent.KEYCODE_MEDIA_PLAY -> "PLAY"
        KeyEvent.KEYCODE_MEDIA_PAUSE -> "PAUSE"
        KeyEvent.KEYCODE_MEDIA_NEXT -> "NEXT"
        KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "PREVIOUS"
        KeyEvent.KEYCODE_MEDIA_STOP -> "STOP"
        KeyEvent.KEYCODE_MEDIA_REWIND -> "REWIND"
        KeyEvent.KEYCODE_MEDIA_FAST_FORWARD -> "FAST_FORWARD"
        KeyEvent.KEYCODE_MEDIA_RECORD -> "RECORD"
        KeyEvent.KEYCODE_VOICE_ASSIST -> "VOICE_ASSIST"
        KeyEvent.KEYCODE_ASSIST -> "ASSIST"
        else -> "KEYCODE_$code"
    }

    private inner class SlotProbe {
        private var token: Long? = null
        private var seen = false

        fun begin(eventTime: Long) {
            token = eventTime
            seen = false
        }

        fun claims(keyCode: Int, eventTime: Long): Boolean {
            if (keyCode != KeyEvent.KEYCODE_MEDIA_RECORD || eventTime != token) return false
            seen = true
            return true
        }

        fun conclude(): Boolean = seen
    }
}

/**
 * Gizli API, bir kez aranır. Null üye = bu build'de yoktur; her hata
 * `unavailable` durumuna düşer, çökme olmaz. Amaçlı reflection (lint PrivateApi).
 */
@SuppressLint("PrivateApi")
private object MediaKeyListenerApi {
    private val lookup: Result<Pair<Class<*>, Method>> by lazy {
        runCatching {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                throw NoSuchMethodException("setOnMediaKeyListener Android 8.0+ ister")
            }
            val listener =
                Class.forName("android.media.session.MediaSessionManager\$OnMediaKeyListener")
            listener to MediaSessionManager::class.java.getMethod(
                "setOnMediaKeyListener",
                listener,
                Handler::class.java,
            )
        }
    }

    val listenerClass: Class<*>? get() = lookup.getOrNull()?.first
    val setMethod: Method? get() = lookup.getOrNull()?.second
    val lookupError: Throwable? get() = lookup.exceptionOrNull()
}

private const val UP_NONE = 0
private const val UP_CONSUME = 1
private const val UP_PASS = 2
