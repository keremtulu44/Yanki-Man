# Değişiklikler

## v1.3.3 — 2026-12 (dinleme bip'i + ses teşhisi)

- **Dinleme başlangıç sesi:** `onListeningReady` artık yalnız haptik değil,
  native `ToneGenerator` bip'i de çalar (`sendBeep()` → `media-cmd` köprüsü →
  `kind:"beep"`). **TTS'den bağımsız** — motor bozukken bile kilitli ekranda
  duyulabilir başlangıç geri bildirimi (önce: kilitli ekranda hiçbir geri
  bildirim yoktu).
- **Teşhis raporuna “ses çıkışı (TTS)” bloğu:** sesli yanıt açık/kapalı,
  doğal ses seçimi, seçili ses kimliği ve motorda kaç Türkçe ses bulunduğu
  (yoksa “TÜRKÇE SES YOK” uyarısı) — “sesli cevap gelmiyor” şikayeti için
  motor/akış ayrımı tek raporda.

## v1.3.2 — 2026-12 (ses kombosu — izinsiz ikinci tetik yolu)

### Yeni: “Ses kombosu (yukarı→aşağı)” tetik kaynağı
- Kısa ses tuşları KeyEvent üretmez (AVRCP mutlak ses), ama her basış
  `VOLUME_CHANGED_ACTION` yayınlar — servis bunu **izinsiz** dinler
  (adb/Shizuku gerekmez; `SET_MEDIA_KEY_LISTENER` düştüğünde bile çalışır).
- Gesture: **yukarı → 500 ms içinde aşağı** → tetik. Net ses değişimi 0
  (yukarı 1 + aşağı 1) — geri alma gerekmez.
- Güvenlik kilitleri: `STREAM_MUSIC` filtresi; aynı çift 150 ms tekrarı yok
  sayılır; kola ARASINA gelen ikinci yukarı kolu sıfırlar (**tutma rampası
  U,U,U asla tetiklemez**); tetikten sonra 1 sn soğuma; sınır basışı
  (değer değişmedi) yok sayılır.
- Kalp atışa `volEvents` (yayın yolu teşhisi) + `lastComboAt` eklendi;
  teşhis raporu “ses yayını / son kombosu” satırını ve tetik kaydında
  `via=combo` kaynağını gösterir.
- Ayarlar → “Ses kombosu (yukarı→aşağı)” şalteri (`trigger.comboMs`).

## v1.3.1 — 2026-12 (teşhis dürüstlüğü)

### Teşhis raporu artık tuzağı söylüyor (media-diag)
- **Yapılandırma uyarıları:** `etkin: KAPALI` veya `yakalama: AÇIK` görürsen rapor
  doğrudan yazar — "yakalama kapansa bile tetiklenmez" / "bu modda tetik YOK".
  Kullanıcı "match" satırını görüp tetik beklerken ikilinin biri açıksa anında görülür.
- **"3/3 gördü" yalanı düzeltildi:** herhangi bir `capture match` (ör. 1/1)
  "3/3 gördü" diye sunuluyordu; artık gerçek eşleşme durumu
  (`capture match 1/1`, `capture hold 800ms match`) aynen yazılır.
- **Basılı tutma jesti analizi:** UP, DOWN'dan eşikten önce geliyorsa
  (`capture hold 0ms` vb.) rapor "eşik HİÇ DOLMADI — Jest=Tek seç" der.
  Hold jestinde küme sayımı bağlayıcı olmadığı için "jesti seçili bırak"
  tavsiyesi artık verilmiyor.
- **Tetik kaydı denetimi:** etkin + yakalama kapalıyken hiç `trigger` kaydı
  yoksa "hiç tetiklenmedi — jest/anahtar eşleşmesini kontrol et" satırı düşer.

## v1.3.0 — 2026-12 (kulaklık üçlü basış)

### Yeni: üçlü basış → Yankı dinlemeye başlar (başsız)
- **İki yakalama yolu (ikisi birden):**
  - **Gelişmiş** — `MediaSessionManager.setOnMediaKeyListener` (reflection):
    sistem her medya tuşunu session'lardan önce Yankı'ya sorar; eşleşen tuş
    tüketilir (müziğe gitmez), diğerleri iletilir, cevap gelmezse **1000 ms**
    içinde sistem kendisi iletir. İzin yalnız
    `adb shell pm grant com.yanki.app android.permission.SET_MEDIA_KEY_LISTENER`
    ile verilir (Tasker'ın da kullandığı yol). Sistem çapında **tek slot**:
    başkası tutuyorsa `RECORD` tuşu sondajıyla anlaşılır, 30 sn'de bir
    yeniden denenir.
  - **Temel** — aktif MediaSession + **sessiz ses (chirp)**: medya tuşları
    ses çalan UID'den seçim aldığı için 100 ms zero-Data AudioTrack ile tuş
    tutulur; eşleşmeyen tuşlar **bildirim erişimi**yle
    `MediaController.dispatchMediaButtonEvent` ile müziğe iletilir. Bildirim
    erişimi yoksa bu yol **kurulmaz** (tuşu tutup iletememek müziği bozar).
- **Pencere durum makinesi:** varsayılan 700 ms içinde üç basış → native
  `emitDeviceEvent('yankiMediaKey', …)` push'u (RN timer'ları arka planda
  dursa da bridge eventleri çalışır; dosya yalnız `js:false` yedeği taşır).
  Eşleşme yoksa tutulan basışlar **geç iletilir** — tek/çift basış kaybolmaz.
- **Servis:** `YankiMediaService` her zaman açık FGS (`microphone` tipi;
  `RECORD_AUDIO` yoksa başlamaz — API 34+ crash döngüsü koruması), 30 sn
  kalp atışı (`media-service.json`), `yanki-service` düşük önemli kanal.
- **Dosya köprüsü (native modül yok):** `keymap.json` UI→native
  (FileObserver ile anında), `media-keymap.json` tuş olayları + tetik kaydı,
  `media-service.json` durum.
- **Ayarlar → Tuş Atama kartı:** durum pill'i (gelişmiş/temel/kapalı),
  eksik adım satırları (adb komutu kopyala, bildirim erişimi sayfası),
  etkin/yakalama toggle'ları, canlı olay listesi + "son gelen tuşu tetik
  olarak kaydet", tetik özeti, **Samsung** "Asla uyutulmayacak" kısayolu.
- **`app/index.tsx`:** `DeviceEventEmitter` listener → `micPressRef` köprüsü;
  dinlerken/düşünürken yok sayar (submit kullanıcı işi), TTS'teyken kesip
  başlatır, 1.5 sn zincir koruması. **Ekran/kilit açma yok** — kilitli
  onay Normal onay akışıyla aynı (`lib/approval` değişmedi).

### Sınırlar (cihazda doğrulanacak — dürüst kayıt)
- Temel yolda müzik **aktif çalarken** tuşlar müzik uygulamasına gider →
  üçlü basış o an yakalanmaz (sistem kuralı); müzik durunca chirp geri alır.
- Yansıma (reflection) gelecek Android/OEM sürümünde kalkabilir → durum
  alanı `unavailable` der, **çökme olmaz**.
- Servis yalnız **uygulama açılışından** itibaren çalışır (boot receiver
  yok); süreç ölünce `START_STICKY` ile döner, uygulama açılınca yeniden kurulur.
- Havit H655BT firmware'inin üçlü basışı `NEXT`'e çevirmesi ihtimali →
  Ayarlar → Tuş Atama → Yakalama modu ile cihazda ölçülür.

### v1.3.0 eklentileri — kişisel kullanım turu
- **Sesli medya komutları (yerel, çevrimdışı, LLM yok):** sohbete/sese
  "müziği başlat · durdur · sonraki/önceki şarkı · ileri/geri sar ·
  sesi artır/kıs · sesi %20 artır · sesi yüzde 50 yap · sesi tam aç ·
  sesi kapat" → `lib/media-cmd.ts` (token ayrıştırıcı, ASCII-Türkçe uyumlu;
  müzik öznesi şart — "şunu durdur" LLM'e gider) → `media-cmd.json` dosya
  köprüsü → servis `dispatchMediaKeyEvent` / `setStreamVolume(STREAM_MUSIC)`
  uygular. Sıra: online kontrolünden ve meşguliyet kuyruğundan ÖNCE.
- **Jest seçimi (Tuş Atama):** yakalanan tuşa karşı **Tek / Çift / Üçlü /
  Basılı tut (650 ms)** seçimi — oyun kurulumu gibi. Native durum makinesine
  hold modu eklendi: eşik dolunca tetik, kısa basış normal akışa bırakılır
  (müzik tuşu kaybolmaz); `taps` sınırı 1..5'e açıldı.
- **Orta tuş ailesi eşleşmesi (saha teşhisiyle):** Bluetooth orta tuşu
  Android 12+'da `PLAY_PAUSE` (85) değil, duruma göre `PLAY` (126) /
  `PAUSE` (127) gönderir (MediaSessionService AVRCP'yi çevirir); bazı
  kulaklıklar/kablolar `HEADSETHOOK` (79) kullanır — tetik tek koda
  bağlıyken hiçbir basış eşleşmiyordu ("3× bas, sonuç yok"). Artık tetik
  aileden biriyse (79/85/126/127) **tüm aile sayılır**; uygulamanın kendi
  medya komut yankıları `pendingResend` ile sayımdan düşer (yanlış
  tetikleme imkânsız); üçlü sayım yabancı tuşla kesilirse tutulan
  basışlar anında çalara iletilir. Teşhis kayıtlarına `REWIND` /
  `FAST_FORWARD` adları eklendi, Ayarlar'da tetik "orta tuş ailesi"
  olarak işaretlenir. **Not:** bazı kulaklık firmware'leri çift/üçlü basışı
  kendi başına NEXT/PREVIOUS'a çevirip telefona tek olay yollar — bu
  durumda üçlü basış ham olarak görünmez (kulaklık uygulamasından
  kapatılabilir).
- **Araştırma URL temizliği:** "Web bulguları" önizlemesinde çıplak URL'ler
  alan adına indirgenir (duvar kırılır); kaynak listesi **dokununca açılır**.
- **İzin matrisi tamamlandı:** `SET_MEDIA_KEY_LISTENER` manifest'te yoktu →
  `pm grant` etkisizdi; eklendi (app.json + patch required + CI need_perm).
  CI artık **11 izni** şart koşar, **5 yasak izni** (USE_EXACT_ALARM,
  BIND_NOTIFICATION_LISTENER_SERVICE, SYSTEM_ALERT_WINDOW, READ/WRITE_
  EXTERNAL_STORAGE) aapt çıktısında yasaklar. `tools:node="remove"`
  talimatları korunur (kütüphane izni sızıntısını engeller).

### Altyapı
- `FOREGROUND_SERVICE_MICROPHONE`: `app.json` + `patch-android.js` kontrolü +
  CI `aapt2` denetimi. İki Kotlin sınıfı prebuild sonrası projeye kopyalanır,
  `MainActivity` `onCreate` + `onResume` enjeksiyonu (izin dialogu dönüşü de
  yakalanır).
- `lib/keymap.ts` + saf `lib/keymap-parse.ts` + `scripts/keymap.test.ts`
  (50 test); `test:all` zincirine eklendi. `lib/permissions.ts`: bildirim
  erişimi + Samsung pil sayfası yardımcıları.

### Kalibrasyon teşhisi (v1.3.0 tur 2 — cihaz ölçümü altyapısı)
- **Yakalama modunda canlı sayaç:** gerçek makinenin ne sayacağını
  logcat/UI gösterir — `capture 1/3 → 2/3 → capture match 3/3`
  (hold jesti: `capture hold <ms> ms [match]`). Geçiş (pass) değişmez;
  sayaç yalnız teşhisi. Tetik-dışı tuş sayımı aynen keser (gerçek
  makine gibi). Kalibrasyon protokolü (1/2/3/uzun basış → logcat) bu
  satırlarla doğrudan okunur: kaç ham olay geldiği, pencereye sığıp
  sığmadığı ve firmware'in üçlü basışı çevirip çevirmediği tek bakışta.
- **Tap modu durum adları ayrıştı:** ara basışlar artık `hold` değil
  `count 1/3` (hold jesti `hold`'u korur); eşleşen UP/tekrar `match`
  yazar — logcat'te "bekleme" ile "eşleşme" karışmaz.
- **Dürüst tetik kaydı:** `fireMatch` logu JS teslimatını söyler —
  eşleşme olup `js:false` kaldığında logcat `GÖNDERİLEMEDİ` der.
- **JS yolunu ayırma testi:** Tuş Atama → "JS yolunu test et"
  (`simulateMediaTrigger`) — kulaklık/native gerekmeden `yankiMediaKey`
  olayı yerden yayılır: dinleme başlarsa JS+bridge+tanıyıcı tamamdır.
- **Teşhis raporu zengin:** "Teşhis çalıştır" artık `keymap.json`
  (etkin/yakalama/tetik/jest), `media-service.json` (yol/izin/slot/hata)
  ve son 12 tuş olayunu da içerir — tek kopyalanabilir blok, adb gerekmez.
- **`pendingResend` birikimi kapatıldı:** session kopyası hiç gelmeyen
  yankı anahtarları 10 sn sonra atılır (64+ kayıtta tarama).
- **Senaryo testleri (cihazsız):** `lib/media-key-machine.ts` — native
  `handleKey`/`captureState`/`flushBuffered` portu — üzerinde 15 senaryo
  / 50 kontrol: pencere aşımı, yabancı tuş kesmesi, aile karışımı,
  yankı koruması, hold eşiği, repeat, yakalama sayacı, **müzik çalarken
  yol B eşleşir / yol A çalara iletir**, UP_PASS akışı. CI'ya eklendi.
- **Müzik çalıyor dürüstlüğü:** `media-service.json` heartbeat'e
  `foreignPlaying` eklendi; temel yol + müzik çalarken Ayarlar'da canlı
  uyarı ("üçlü basış o an yakalanmaz — müzik durunca chirp geri alır"),
  teşhis raporunda `müzik=ÇALIYOR` satırı.
- **Cihaz teşhisi tur3 (ölçüm sonuçlarıyla):** yakalama sayacı pencere
  dışı basışta aralık ipucu verir (`capture 1/3 (önceki +2412ms)`) —
  "yavaş basış" ile "firmware tek olay yolluyor" anında ayrışır;
  rapora **kalıp analizi** eklendi (aralıklar, en büyük küme/pencere,
  NEXT/PREVIOUS çevirimi, sayaç 3/3 gördü mü, tetik kaydı);
  heartbeat'e **native ses rotası** (`çıkış=bluetooth|wired|speaker`)
  — `GET_DEVICES_OUTPUTS` ile, JS köprüsü gerekmeden.
- **Cihaz bulgusu + kalibrasyon rehberi:** Havit H655BT kılavuzu — MFB'de
  üçlü basış tanımsız, **çift basış = sesli asistan** (firmware çift basışı
  telefon'a yollamaz → üçlü tetik bu kulaklıkta imkânsız); NEXT/PREVIOUS
  **ses tuşunu1 sn basmak** (kısa basış = ses). Yakalama kutusuna
  adım adım kalibrasyon rehberi eklendi (MFB tek/çift/üçlü + ses tuşu
  uzun basış); önerilen tetik: **Jest=Tek + NEXT/PREVIOUS**.

## v1.2.0 — 2026-12 (görsel + ses + izin)

### Kritik düzeltmeler
- **"Başta logo ve şekiller yok, ikonlar boş kutu"** → kök neden: `expo-asset`
  font yüklerken `expo-file-system` native modülünü arıyordu, bağımlılık yoktu.
  `expo-file-system@18.0.12` eklendi; ayrıca **6 font APK'ya gömüldü**
  (`expo-font` plugin). Fontlar artık ilk açılışta hazır.
- **Font aile adı**: Manrope'nin 5 ağırlığı da iç adında "Manrope" taşıyordu;
  APK'ya gömülünce `fontFamily` eşleşmiyordu. `scripts/brand/rename-weights.py`
  ile ağırlık adları eşitlendi.
- **"Sesli olunca çöküyor"** → motor ısıtma (açılışta), cümle başına bekçi
  zaman aşımı, ilk cümlede tek yeniden deneme, mikrofon öncesi `stopSpeaking()`.
  Hiç geri çağrı gelmezse "okuyorum"da asılı kalmıyor.
- **"Ses kadın ve kötü"** → ses puanlama (ağ sesi > yerel, erkek önceliği),
  `naturalVoice` varsayılan, yeni perde seti (`Doğal/Sıcak/Tok`), yenilenen
  ses sayfası (ilk 5 ses, örnek, dil paketi kısayolu).
- **"Başta izin isteme"** → 3 adımlı `Onboarding`: tanıtım → bildirim+mikrofon →
  ses / tam saat / dil paketi. Atla seçeneği var.
- **İkonlar/simge**: sıfırdan çizilen "yankı halkaları + radyo lambası" simgesi
  (SVG kaynak + 6 PNG), ayrıca **tek renk bildirim simgesi** ve Android 13
  temalı ikon desteği (`monochromeImage`).

### Android izinleri (araştırma sonrası)
- `USE_EXACT_ALARM` **kaldırıldı** (yalnızca çalar saat/takvim; Play politikası).
- `BIND_NOTIFICATION_LISTENER_SERVICE` **kaldırıldı** (native servis yok).
- `SCHEDULE_EXACT_ALARM` + `RECEIVE_BOOT_COMPLETED` kaldı; eksikse hatırlatıcı
  **inexact** kurulur ve UI bunu söyler.
- Bildirim kanalları doğru önemle oluşturuluyor (`yanki-reminders` HIGH).
- `lib/permissions.ts`: tek kaynak — bildirim, tam saat, uygulama ayarları,
  TTS dil paketi sayfalarını açan yardımcılar.
- CI: `aapt dump permissions` + APK içinde font varlığı **doğrulanıyor**;
  eksikse build kırılır.

### Görsel / deneyim
- Tema: daha katmanlı yüzeyler (`shell` → `shellHi` → `shellRaised`), 3 duraklı
  kart gradyanı, ince üst ışık (`Card glow`), seçili segment marka rengi.
- `BrandMark`: başlıktaki logo artık uygulama simgesinin vektörel kopyası;
  çevrimiçi/dinlerken nefes alıyor.
- Ana ekran: "GECE RADYOSU · HAZIR" rozeti, üst ışık gradyanı, dinleme durumunda
  farklı alt metin; konuşurken dalga boyu amber.
- Toast: daha büyük, 3,6 sn (uzun hata mesajları okunabilsin).
- `app/_layout.tsx`: splash artık fontlar hazır olana kadar kapanmıyor;
  bildirime dokununca yönlendirme.

### Altyapı
- `expo-splash-screen@0.29.24`, `expo-intent-launcher@12.0.2` eklendi.
- `scripts/patch-android.js` yeniden yazıldı: INTERNET izni, `queries`
  (TTS + tanıma), cleartext, font/izin denetimleri; **idempotent**.
- `scripts/brand/` — SVG kaynaklar + `render.js` + `rename-weights.py`.
- `docs/ANDROID-SES-VE-IZINLER.md` — kök nedenler, izin tablosu, cihaz test
  listesi.
- Sürüm **1.2.0 / versionCode 4**.


## v1.1.0 — 2026-12

### Mimari
- **Yerel yönlendirici** (`lib/router.ts`): niyet → model kararı 0 ms ve 0 ek istek.
  Yönetici LLM çağrısı kaldırıldı; cevap için **tek HTTP isteği**.
- **“Önce kısa” akışı:** kısa/general yanıtlar 220–520 çıktı tokenıyla üretilir,
  mesaj altında **Detaylandır** düğmesi çıkar; dokununca ikinci tur açılır.
- **Akışlı yanıt (SSE):** XHR ile kelime kelime yazım; sunucu desteklemiyorsa
  otomatik akışsız moda düşer. Satır ortasında bölünen parçalar için tampon.
- **Önbellek** (`lib/cache.ts`): web 3 dk, deep 30 dk, quick 2 saat.
- **Zaman aşımı + geri çekilme:** 30 sn (deep 60 sn), 429/5xx’te üstel bekleme ve
  `fleet`’e model düşürme.
- **Kota ölçer:** her istek `usage` tablosuna yazılır; günlük token/istek/gecikme.
- **Yetenek testi:** `/v1/models` + iki minik istek ile streaming ve `usage` alanı tespiti.

### Düzeltilen hatalar
- **Sohbet 200 mesajdan sonra donuyordu:** `ORDER BY createdAt ASC LIMIT 200` en eski
  200 mesajı getiriyordu; yeni mesajlar görünmüyordu. Artık en yeniler alınıp sıralanıyor.
- **Android’de rutin ekleme çalışmıyordu:** `Alert.prompt` yalnızca iOS’ta var.
  Yerine gerçek form sayfası (`RoutineSheet`) geldi.
- **İstek sonsuza kadar “düşünüyor” kalabiliyordu:** fetch’te zaman aşımı yoktu.
  `AbortController` + XHR timeout eklendi.
- **429/kota hatasında tek deneme:** artık geri çekilme + farklı model.
- **Gözlemci kotayı bitiriyordu:** 5 dakikalık polling günde ~576 istek demekti.
  Taban 30 dk, arka planda durur, değişim önce yerel benzerlikle ölçülür.
- **Sesli girişte çift gönderim riski:** `onResult` + manuel bitirme aynı metni
  iki kez gönderebiliyordu; sonuç koruması eklendi.
- **Mikrofon izni istenmiyordu:** `expo-av` ile çalışma zamanı izni.
- **“bugün” kelimesi kod moduna düşürüyordu:** “bug” alt-dize eşleşmesi.
  Kısa sinyaller artık kelime sınırıyla aranıyor (test yakaladı).
- **“peki ya yarın” yanlış yönleniyordu:** devam sorularında önceki model korunuyor.
- **Bildirim okunmadı sayacı donuktu:** reaktif state.
- **Android klavyesi besteciyi kapatıyordu:** `softwareKeyboardLayoutMode: resize` + KAV.
- **TTS markdown okuyordu:** `toSpeech()` ile temizleme, uzun yanıtta özet kesme.
- **favicon 1×1 pikseldi** ve `adaptive-icon` 2048 px / 1,9 MB’dı.
- **Varsayılan “Odak Asistanı” her 30 dk bildirim atıyordu:** varsayılan kapalı.

### Görsel / deneyim
- Tasarım sistemi v2: renk, tipografi ölçeği, gölge, gradyan, dokunma hedefi.
- **Manrope** yazı tipi (5 ağırlık, uygulamaya gömülü).
- **Alt navigasyon** (Sohbet · Gözlemci · Hatırlat · Araştır · Menü) + menü sayfası.
- **Ana ekran kahramanı:** nefes alan küre, karşılama, öneri çipleri.
- **Tam ekran ses katmanı:** canlı transkript, **düzenlenebilir** metin, gönder/iptal.
- **Sohbet balonları yeniden tasarlandı:** avatar, yönlendirme etiketi, zengin metin,
  kopyala/dinle/detaylandır, akan imleç.
- **Ayarlar sayfası:** bağlantı testi, API düzenleme, kota çubuğu, tercihler, veri temizleme.
- **Radar kartı**, takip/rutin/hatırlatıcı/bildirim/hafıza/araştırma kartları yenilendi.
- Erişilebilirlik etiketleri, 44 px dokunma hedefleri, düşük cihazlarda akıcı animasyon.
- Varlık boyutu **4,0 MB → 0,75 MB**.

### Altyapı
- CI yeniden yazıldı: `verify` (tsc + router testleri + Metro bundle) ve `apk` işleri.
- Secret yoksa **debug keystore ile kurulabilir test APK**; secret varsa üretim imzası.
- Her dal push’unda `test-<dal>` etiketli release’e APK yüklenir (telefondan indirilebilir).
- Sürüm: **1.1.0 / versionCode 2**.

## v1.1.1 — 2026-12

### Düzeltilen hatalar
- **Ses kullanınca çökme:** `@react-native-voice/voice` (2019'dan kalma, Android 14 / RN 0.76
  uyumsuz) tamamen kaldırıldı. Yerine Expo uyumlu `expo-speech-recognition` geldi;
  hatalar artık Türkçe mesaja çevriliyor (izin, ağ, tanıma yok).
- **Alt menü ve kartlardaki simgeler görünmüyordu:** ikon fontu uygulama açılmadan
  yüklenmiyordu. Artık `assets/fonts/ionicons.ttf` yerel kopyadan, `useFonts` ile
  uygulama iskeleti çizilmeden önce yükleniyor; ayrıca `expo-font` plugin'iyle APK'ya gömülü.
- `expo-av` bağımlılığı kaldırıldı (yalnızca mikrofon izni için kullanılıyordu).

### Ses
- **Ses seçimi:** Ayarlar → **Ses ve ton**. Cihazdaki Türkçe sesler listelenir, her biri
  tek dokunuşla dinlenir, seçim kalıcıdır.
- **Daha az robot:** perde 0.90 (derin seçenek 0.75), hız 0.98; uzun yanıt cümlelere
  bölünerek okunur (tek düze uzun cümle yerine nefes aralıkları).
- Türkçe ses yoksa Google Konuşma Sentezi'nden dil paketi indirme yönlendirmesi.
