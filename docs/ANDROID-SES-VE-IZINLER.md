# Yankı — Android Ses, İzin ve Görsel Notlar (v1.2)

> Bu belge, v1.1.1'deki "simge yok / sesli okuma çöküyor / ses kadın" geri
> bildirimlerinin **kök nedenlerini** ve uygulanan çözümleri kaydeder.
> Yeni bir sürümde ses veya izin davranışı değişirse önce burayı oku.

---

## 1. "Başta logo ve şekiller yok, ikonlar boş kutu"

### Kök neden
`@expo/vector-icons` çalışma zamanında `expo-asset` üzerinden fontu yükler.
`expo-asset`'in `downloadAsync` yolu **`expo-file-system` native modülüne**
(`expo.modules.interfaces.filesystem.AppDirectories`) ihtiyaç duyar. Bu projede
`expo-file-system` **doğrudan bağımlılık değildi**; Expo SDK 52'de yalnızca
`expo` paketinin içinde (nested) bulunuyordu. Release APK'da `useFonts`
reddedildi → **hem Ionicons hem Manrope** hiç yüklenmedi. Sonuç: boş kutular.

Bu, Expo ekosisteminde bilinen bir tuzak; aynı belirtiyle birçok proje aynı
düzeltmeyi yapmış (bkz. SDK 52/53 "fonts fail to load, icons empty" raporları).

### Yapılan
- `expo-file-system@18.0.12` (SDK 52'nin `bundledNativeModules` sürümü) ve
  `expo-splash-screen@0.29.24`, `expo-intent-launcher@12.0.2` **açık bağımlılık**
  olarak eklendi.
- Fontlar **iki katmanlı** yüklendi:
  1. `expo-font` config plugin → 6 font (Ionicons + Manrope×5) **APK içine gömülü**
     (`android/app/src/main/assets/fonts`). Ağ/asset indirmesi gerekmez.
  2. `useFonts` ile çalışma zamanı yedeği.
- `lib/fonts.ts` yorumları güncellendi; `SplashScreen.preventAutoHideAsync()`
  ile fontlar hazır olmadan ekran çizilmiyor (`app/_layout.tsx`).

### Font aile adı tuzağı (kritik)
Manrope'nin beş ağırlığı da iç adında `Manrope` ailesini taşır. APK'ya
gömüldüğünde Android aileyi iç addan okur ve `fontFamily: 'Manrope_800ExtraBold'`
**eşleşmez** (yazı sistem fontuna düşer). Bu yüzden:

```bash
python3 scripts/brand/rename-weights.py   # her ağırlığı kendi adına çevirir
```

Betik `assets/fonts/Manrope_*.ttf` içindeki `name` tablosunu günceller:
`Manrope_800ExtraBold.ttf → aile adı "Manrope_800ExtraBold"`.
**Font dosyası değişirse betiği yeniden çalıştır.**

### CI güvencesi
Workflow artık şunları doğruluyor (build kırılır):
- 4 fontun `assets/fonts` altında olduğu
- APK içinde `assets/fonts/ionicons.ttf`, `Manrope_800ExtraBold.ttf`
- `aapt dump permissions` ile RECORD_AUDIO, POST_NOTIFICATIONS, SCHEDULE_EXACT_ALARM

---

## 2. "Sesli olunca çöküyor"

### Kök nedenler (birden fazla)
1. **Motor hazır değilken `speak()`**: expo-speech Android'de `TextToSpeech`
   örneğini `by lazy` kurar. İlk çağrıda motor henüz bağlanmamışsa istek
   kuyruğa alınır; bazı motorlarda `onInit` ana iş parçacığında `speakOut`
   çağırır ve **ANR / donma** oluşur (expo/expo#... raporları: "first speech
   after app start blocks main thread").
2. **`shutdown()` sonrası ölü örnek**: `OnActivityDestroys` içinde motor
   kapatılıyor ama modül yaşıyor. Uygulamadan çıkıp geri girince her `speak()`
   sessizce başarısız oluyor (bazı sürümlerde çökme).
3. **Geri çağrı yok**: `TextToSpeech.speak()` dönüş değeri yok sayılıyor →
   bazı durumlarda ne `onDone` ne `onError` gelir; "konuşuyor" durumu kilitlenir.
4. **Mikrofon + TTS aynı anda**: audio focus çakışması tanıyıcıyı çökertir.

### Yapılan (`lib/tts.ts`)
- `warmUpTTS()` — uygulama açılışında motor sessizce ısıtılır (`isSpeakingAsync`).
- `speakOnce()` sarmalayıcısı: her cümle için `done | stopped | error` sözü +
  **bekçi zaman aşımı** (9 sn / metin uzunluğuna göre). Hiç geri çağrı gelmezse
  hata sayılır → arayüz sonsuz "okuyorum"da kalmaz.
- İlk cümlede hata olursa **280 ms bekleyip bir kez yeniden dene** (motor
  bağlanma yarışı).
- `stopSpeaking()` her `speak()` başında çağrılır; `runToken` ile yarış koşulları
  kesilir.
- Mikrofon açılmadan önce `app/index.tsx` içinde `await stopSpeaking()`.

### Doğrulama
`app/_layout.tsx` → `warmUpTTS()` + `Speech.isSpeakingAsync()`. Bu, cihazda
ilk "dinle" dokunuşunda motorun çoktan bağlı olmasını sağlar.

---

## 3. "Ses kadın ve kötü"

### Gerçek
Android'de Türkçe ses **cihazın TTS motorundan** gelir (genelde Google Konuşma
Sentezi). Google'ın Türkçe paketindeki yerel ses ağırlıklı olarak **kadın ve
sentetik**tir. Erkek Türkçe ses çoğu cihazda yok; "network" (çevrimiçi) sesler
ise belirgin şekilde daha doğaldır.

### Yapılan
- `lib/tts.ts` → `scoreVoice()`: **ağ sesi (−3), yüksek kalite (−2), erkek (−4),
  kadın (+2)**. Varsayılan "en doğal" ses otomatik seçilir.
- `Prefs.naturalVoice` (varsayılan `true`): otomatik seçim; `false` ise listeden
  elle seçim.
- `VoiceSheet` yenilendi: "Otomatik (önerilen)", ilk 5 ses, "tümünü göster",
  örnek dinleme, perde (`Doğal / Sıcak / Tok`), dil paketi indirme kısayolu.
- Varsayılan pitch **`0.88`** ("Tok"), rate `0.97`. 1.0'ın belirgin altındaki
  perde göğüs rezonansını artırıp tınıyı kalınlaştırır. "Sıcak" 0.98 ve
  "Doğal" 1.06 seçenekleri duruyor.
- Kötü ses hâlâ kötüyse **yapısal çözüm**: sunucu tarafı nöral TTS (bkz. §6).

---

## 4. İzinler — Android 13/14 gerçekleri

| İzin | Ne zaman | Davranış |
|---|---|---|
| `POST_NOTIFICATIONS` (13+) | Çalışma zamanı | Bir kez sorulur. Reddedilirse hatırlatıcı **kurulur ama görünmez**. |
| `SCHEDULE_EXACT_ALARM` (12+) | Android 14'te **yeni kurulumda KAPALI** | "Alarms & reminders" özel erişimi ayrı sayfa. Yoksa expo-notifications **inexact** alarm kurar → uygulama kapalıyken birkaç dk gecikme. |
| `USE_EXACT_ALARM` | **Kullanılmıyor** | Yalnızca çalar saat/takvim uygulamaları; Play politikası. **Manifestten engellendi.** |
| `RECORD_AUDIO` | Çalışma zamanı | `expo-speech-recognition` kendi sorar; Onboarding'de önceden istenir. |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | **Kaldırıldı** | Hiçbir native servis yok; gereksiz izin Play'de sorun. |

### Uygulananlar
- `lib/permissions.ts`: tek kaynak. `requestNotifications()`, `openAppSettings()`,
  `openExactAlarmSettings()` (`android.settings.REQUEST_SCHEDULE_EXACT_ALARM`),
  `openTtsInstallScreen()` (`com.android.settings.TTS_SETTINGS`).
- **Bildirim kanalları** ilk oluşturmada doğru önem derecesiyle kurulur
  (`yanki-reminders` HIGH, `yanki-alerts` DEFAULT). Android 8+'ta kanal ayarı
  sonradan değiştirilemez.
- `components/Onboarding.tsx`: ilk açılışta 3 adım — tanıtım → izinler
  (bildirim + mikrofon) → ses/tam saat/dil paketi. "Atla" var, zorlamıyor.
- `RemindersScreen`: izin yoksa "Düzelt" bağlantısı; `ReminderInput` kurmadan
  önce izin durumunu kontrol ediyor.
- `SettingsSheet` → "Sistem izinleri" kartı: bildirim, tam saat, uygulama
  ayarları, konuşma sentezi kısayolları.

---

## 5. Görsel varlıklar (v1.2)

| Varlık | Kaynak | Not |
|---|---|---|
| `assets/icon.png` | `scripts/brand/icon.svg` | 1024², "yankı halkaları + radyo lambası" |
| `assets/adaptive-icon.png` | `scripts/brand/adaptive-foreground.svg` | 66% güvenli alan |
| `assets/adaptive-background.png` | `scripts/brand/adaptive-background.svg` | yedek zemin |
| `assets/notification-icon.png` | `scripts/brand/notification.svg` | **tek renk silüet** (Android zorunluluğu) |
| `assets/splash.png` | `scripts/brand/splash.svg` | `imageWidth: 220` ile ortalanır |
| `assets/favicon.png` | icon.svg | 64² |

![Marka varlıkları](images/marka-varliklari.png)

Yeniden üretmek için (resvg-js gerekir):

```bash
node scripts/brand/render.js      # SVG → PNG (render.js örnek; resvg-js)
```

> Eski simge simsiyah (17,17,17) bir zeminde koyu bir motiften oluşuyordu;
> launcher'da siyah bir kare olarak görünüyordu. Yeni simge açık zeminli,
> 48 px'e indirildiğinde bile okunuyor.

---

## 6. Yapısal "ses" çözümü (öneri)

Cihaz TTS'i ile "premium" ses olmuyor. Uzun vadeli seçenek:

1. ApiWrapper sunucusuna `POST /v1/audio/speech` (OpenAI uyumlu) proxy ekle;
   arka planda Groq/Edge/ElevenLabs TTS.
2. İstemcide `lib/tts.ts` → `speakRemote()`: dönen mp3'ü `expo-audio` ile çal.
3. Ağ yoksa/başarısızsa cihaz TTS'ine düş (mevcut yol).
4. Ayarlar → Ses: "Cihaz sesi / Sunucu sesi" seçimi.

Bu değişiklik **sunucu tarafı** gerektirdiği için v1.2 kapsamına alınmadı; sözleşme
`sunucu /v1/audio/speech` hazır olunca istemci 40 satırla bağlanır.

---

## 7. Bilinen sınırlar

- **"Hey Yankı" uyandırma** yok (Porcupine/foreground servis gerekir; Play
  politikası ve pil etkisi). Şu an dokun-konuş.
- **Bildirim dinleyici** (v1.3): `YankiNotificationListener` **var** — ama
  yalnız `getActiveSessions` yetkisi taşır (tuş iletimi için); bildirimler
  okunmaz/işlenmez. Kullanıcı Ayarlar → Bildirim erişimi'nden açar.
  `BIND_NOTIFICATION_LISTENER_SERVICE` yine `uses-permission` olarak
  İSTENMEZ (yalnız `<service android:permission>` niteliği).
- **Exact alarm** izni kullanıcı vermezse hatırlatıcı ±birkaç dakika kayabilir.
- Uygulama kapalıyken gözlemci taraması **yok** (WorkManager/foreground servis
  gerekir). Açıkken 30 dk aralıkla çalışır.

---

## 8. Test kontrol listesi (cihazda)

- [ ] İlk kurulumda ikonlar/logo görünüyor (boş kutu yok)
- [ ] Açılışta splash → ana ekran, boşluk yok
- [ ] Onboarding: bildirim izni diyaloğu çıkıyor, mikrofon izni çıkıyor
- [ ] Sesli yanıt çökmeden okunuyor; "Durdur" çalışıyor
- [ ] Ayarlar → Ses: ses listesi geliyor, örnek dinleme çalışıyor
- [ ] Hatırlatıcı kur → bildirim geliyor (izinliyse)
- [ ] Ayarlar → Sistem izinleri: her satır doğru sayfayı açıyor
- [ ] Uygulamadan çık → geri gir → ses hâlâ okuyor (ölü motor yok)

---

## 9. Kulaklık üçlü basış (v1.3) — mimari, köprü, cihaz testi

### Ne yapılır
`YankiMediaService` (her zaman açık FGS, mikrofon tipi) kulaklık medya
tuşunu **iki yolla** yakalar; eşleşince JS'e `yankiMediaKey` push'u gider ve
`app/index.tsx` `micPress()` ile dinlemeye başlar. **Ekran açılmaz, kilit
kalkmaz**; kilitli onay Normal onay akışıyla aynıdır.

### Yol B — gelişmiş (öncelikli)
- `MediaSessionManager.setOnMediaKeyListener` (reflection, `@SystemApi`):
  sistem her tuşu **her session'dan önce** dinleyiciye sorar.
  `true` = tüket (müziğe gitmez), `false` = ilet; cevap yoksa sistem
  **1000 ms** içinde kendisi iletir (güvenlik ağı — pencere bunun altında).
- İzin: `android.permission.SET_MEDIA_KEY_LISTENER` =
  `signature|privileged|development` → **yalnız**:
  ```
  adb shell pm grant com.yanki.app android.permission.SET_MEDIA_KEY_LISTENER
  ```
  (Tasker'ın resmi komutu ile aynı. Güncellemelerde kalıcıdır.)
- **Tek slot:** başka uygulama (Tasker vb.) tutuyorsa kayıt sessizce yutulur.
  Tespit: kayıt sonrası etiketli `RECORD` DOWN+UP çifti gönderip geri
  dönüp dönmediğine bakılır (`slotOwned`); değilse 30 sn'de bir yeniden
  denenir. Durum `slot başkasında` pill'i ile gösterilir.
- Yansıma gelecek Android/OEM'de kalkabilir → `lastError` alanı yazar,
  çökme olmaz; varsa temel yola düşülür.

### Yol A — temel (bildirim erişimi)
- Medya tuşları yalnız **media button session**'a gider ve bu session ses
  **çalan UID**'den seçilir (AOSP `MediaSessionStack`). TextToSpeech motorun
  UID'inde çaldığı için tuşu tutmak adına servis **100 ms sessiz AudioTrack**
  (zero-Data, USAGE_MEDIA) çalar; müzik tekrar çalmaya başlayınca tuş ona
  geçer, müzik **durunca** `AudioPlaybackCallback` chirp'i tekrar tetikler.
- Eşleşmeyen tuşlar: `getActiveSessions` (bildirim erişimi) +
  `MediaController.dispatchMediaButtonEvent` ile yabancı session'a iletilir.
  **Bildirim erişimi yoksa yol A kurulmaz** — tuşu tutup iletememek müzik
  tuşlarını bozar.
- **Sınır:** müzik **aktif çalarken** tuşlar müzik uygulamasına gider →
  üçlü basış o an yakalanmaz (sistem kuralı; `config.isActive()` şartı).

### Durum makinesi (ortak)
- Tetik varsayılanı: `PLAY_PAUSE` ×3, **700 ms** pencere (basışlar arası).
- Aday basışlar tüketilir; pencere dolup eşleşme yoksa **geç iletilir**
  (session varsa doğrudan; yoksa yeniden gönderim + `pendingResend` koruması).
  Tek/çift basış **kaybolmaz**, yalnız gecikir (≤ pencere).
- AVRCP tuşları `downTime=0` gelir → eşleştirme `eventTime` ile yapılır.
- Eşleşme → `emitDeviceEvent('yankiMediaKey', {matched, keyCode, keyName, at})`;
  JS yoksa `media-keymap.json`'a `js:false` tetik kaydı düşer.

### Dosya köprüsü
| Dosya | Yön | İçerik |
|---|---|---|
| `keymap.json` | UI→native | enabled, capture, trigger (keyCode/taps/windowMs); `FileObserver` anında okur |
| `media-keymap.json` | native→UI | tuş olayları + tetik (en yeni başta, ~40 kayıt) |
| `media-service.json` | native→UI | 30 sn kalp atışı: path, granted, notificationAccess, slotOwned, error |

Varsayılanlar JS (`lib/keymap-parse.ts`) ile senkron: keyCode 85, taps 3,
windowMs 700, enabled true, capture false. `context.filesDir` ==
expo-file-system `documentDirectory`.

### Cihaz test kontrol listesi
- [ ] `adb shell pm grant com.yanki.app android.permission.SET_MEDIA_KEY_LISTENER`
      → Ayarlar → Tuş Atama durum pill'i **"aktif · gelişmiş"**
- [ ] Pil optimizasyonu yoksa: bildirim erişimi aç → **"aktif · temel"**
- [ ] Yakalama modunu aç → Havit H655BT triple-press'i **ne gönderiyor**?
      (`PLAY_PAUSE` ×3 mi, firmware `NEXT` mi — kayıtlardan görülür)
- [ ] Tek basış: müzik **geç** de olsa tepki veriyor mu (iletim)?
- [ ] Üçlü basış: ekran AÇILMADAN "Yankı" dinlemeye başlıyor mu? (10 tur)
- [ ] Kilitli ekranda aynı test (S24 FE: kod 11 riski — 10 tur kesintisiz)
- [ ] `logcat -s MediaSessionService YankiMediaService` →
      "Sending KeyEvent …" / "üçlü basış eşleşti" satırları
- [ ] `adb shell dumpsys media_session` → Yankı session'ı görünüyor mu (yol A)
- [ ] Samsung: Ayarlar → Batarya → Asla uyutulmayacak listesinde Yankı var mı
- [ ] Servis öldürüldü (uygulama kapat/aç) → durum pill'i yeniden "aktif"
