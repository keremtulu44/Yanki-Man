# Değişiklikler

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
