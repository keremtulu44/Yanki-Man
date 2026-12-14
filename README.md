# 🔔 YANKI — Gece Radyosu

> Kulaklıkla çalışan kişisel AI asistanı. Eller serbest; yürürken, çalışırken, dinlenirken.

```
Aktif saatler: 17:00 – 22:00
Uyandırma: dokun-konuş (✅) · "Hey Yankı" (planlı)
Dil: TR + EN karışık
Tema: gece siyahı · firuze vurgu · sıcak amber
Sürüm: v1.3.1 (web yönlendirme · kaynak/TTS filtreleri · yerel saat)
```

---

## 1. Ne yapar?

- **Hızlı yanıt:** kısa soruya 1–2 cümle, “Detaylandır” ile uzatma
- **Güncel bilgi:** borsa, kur, hava, haber gibi sorularda **tek çağrıda** web araması (Exa)
- **Derin araştırma:** web → deep sentez, kaynaklı yanıt
- **Gözlemci:** “doları takip et” → anlamlı değişimde müziği kesip bildirir
- **Hatırlatıcı:** doğal dil (“yarın 09:00 toplantı”) → cihazda zamanlanır
- **Kulaklık üçlü basış:** Play/Pause'a üç kez bas → Yankı dinlemeye başlar (ekran açılmaz; Ayarlar → Tuş Atama). Orta tuş ailesi sayılır: PLAY/PAUSE/PLAY_PAUSE/HEADSETHOOK (79/85/126/127) — kulaklığın hangisini gönderdiği önemli değil
- **Hafıza:** seninle ilgili notlar + dönem özetleri
- **Rutinler:** belirli saatte özet / bildirim / sesli okuma
- **Bildirim kutusu:** gelen bildirimleri tek dokunuşta özetler
- **Telegram:** yanıtlar ve hatırlatıcılar Telegram’a da gider

Yankı bir sohbet botu değil — **takip eden ve bildiren** asistandır.

---

## 2. APK (telefondan kur)

En son test APK’sı (bu dal için sabit bağlantı, her push’ta güncellenir):

**https://github.com/keremtulu44/Yanki-Man/releases/download/test-arena-acb01985-yanki-man/yanki-test.apk**

Tüm sürümler: https://github.com/keremtulu44/Yanki-Man/releases

- `test-…` etiketli *pre-release* → test APK (debug keystore ile imzalı)
- `v1.1.0` etiketli sürüm → gizli anahtarlarla imzalanmış üretim APK’sı

Kurulum: APK’ya dokun → “bilinmeyen kaynaklara izin ver” → kur. Aynı imzayla
gelen güncellemeler üzerine kurulabilir.

> Her push’ta CI otomatik olarak APK üretir. `main`’e veya `v*` etiketine giden
> build’ler sürüm APK’sı, dal build’leri test APK’sı olarak yayınlanır.

---

## 3. Hızlı başlat

```bash
git clone https://github.com/keremtulu44/Yanki-Man.git
cd Yanki-Man
npm install
cp .env.example .env      # API adresi + anahtar
npm start                 # Expo Go / emulator
```

Kontroller:

```bash
npm run test:all          # tüm regresyon testleri (gerçek SQLite + saf JS)
npm run test:web-routing  # 20 senaryo: rota, API alias, ekran ve TTS (mock)
npx tsc --noEmit          # tip kontrolü
npx expo export --platform android   # bundle doğrulama (Android SDK gerekmez)
```

APK’yı yerelde üretmek (Android SDK + JDK 17 gerekir):

```bash
npm run build:android
# çıktı: android/app/build/outputs/apk/release/app-release.apk
```

---

## 4. Mimari — neden yönetici model yok?

Her mesajda ayrı bir “yönetici LLM” çağırmak gecikmeyi +0,6–1,3 sn artırır ve
günlük istek kapasitesini yarıya indirir (≈266 → ≈133). Yankı bunun yerine
**yerel, deterministik bir router** kullanır: 0 ms, 0 ek istek, cevap için tek API çağrısı.

```
ses/metin → yerel router → ilgili hafıza ve kişisel bağlam → API çağrısı (akış) → yanıt
                                                        ↓ kullanıcı isterse
                                                    “Detaylandır” (1 istek)
```

Ayrıntılı hesap, niyet tablosu ve kota gerçeği: [`docs/MIMARI.md`](docs/MIMARI.md)

Gerçek AI/veri yetenekleri, sınırlamalar ve aşamalı ürün planı: [`docs/URUN-YETENEK-HARITASI-VE-PLAN.md`](docs/URUN-YETENEK-HARITASI-VE-PLAN.md)

AI ürün kararlarından dosya bazlı uygulama fazlarına: [`docs/AI-ENTEGRASYON-UYGULAMA-PLANI.md`](docs/AI-ENTEGRASYON-UYGULAMA-PLANI.md)

| Niyet | Model | Çıktı | Gecikme |
|---|---|---|---|
| selam / kısa soru | `fast` | 220 token | ~1 sn |
| varsayılan | `fleet` | 520 token | ~1–2 sn |
| güncel veri / açık araştırma | `web` | 900 token | ~2–4 sn |
| derin analiz / karşılaştırma (araştırma komutu olmadan) | `deep` | 2.200 token | ~4–8 sn |
| kod | `code` | 1.600 token | ~2–4 sn |
| saat / tarih | `local` (API çağrısı yok) | 0 | 0 sn |

Web yalnız tek JSON çağrısı yapar; `web` başarısızsa sessizce `fleet`/`fast`’a düşmez. Kaynak URL’leri ekranda kalır, TTS’te okunmaz. Şehir belirtilmeyen hava sorusu sabit şehir tercihini kullanır; şehir yoksa sorar. 20 senaryoluk ayrıntılı rapor: [`docs/WEB-ARASTIRMA-TEST-RAPORU.md`](docs/WEB-ARASTIRMA-TEST-RAPORU.md).

Kota korumaları: 3 dk web önbelleği · gözlemci taban 30 dk + arka planda durur ·
değişim karşılaştırması önce yerel · “önce kısa” çıktı sınırları · günlük kullanım sayacı.

---

## 5. Proje yapısı

```
app/
├── _layout.tsx              # SafeArea + Toast + font yükleme
└── index.tsx                # orkestrasyon (ekranlar arası durum)
components/
├── screens/                 # Chat / Observer / Reminders / Research / Extras
├── sheets/                  # Model / Ayarlar / Rutin / Hızlı işlem / Menü
├── ui/                      # Card, Pill, Sheet, Toggle, Segmented, Toast
├── Orb.tsx                  # marka küresi (nefes alan)
├── Composer.tsx             # yazma + mikrofon + gönder
├── VoiceOverlay.tsx         # tam ekran dinleme (düzenlenebilir transkript)
├── RichText.tsx             # hafif markdown
├── ChatBubble.tsx           # sohbet balonları
├── BottomNav.tsx / AppHeader.tsx
└── …Card.tsx                # takip, rutin, hatırlatıcı, bildirim, hafıza, araştırma
lib/
├── router.ts                # yerel niyet yönlendirici + testler
├── assistant.ts             # router → bağlam → tek çağrı
├── apiwrapper.ts            # OpenAI uyumlu istemci: SSE, timeout, retry, fallback
├── cache.ts                 # kısa ömürlü yanıt önbelleği
├── metrics.ts               # token/gecikme ölçümü, günlük bütçe
├── memory.ts                # özet + ilgili hafıza (light mod)
├── observer.ts              # takip + değişim algılama
├── automation.ts            # rutinler
├── reminders.ts             # TR zaman ayrıştırma + bildirim
├── speech.ts / tts.ts       # STT + TTS
├── storage.ts               # SQLite + SecureStore
├── settings.ts              # tercihler
├── theme.ts                 # tasarım sistemi v2
├── permissions.ts           # bildirim / tam saat / TTS sayfaları
└── fonts.ts                 # Manrope + Ionicons (gömülü + yedek)
scripts/
├── router.test.ts           # davranış testleri
├── patch-android.js         # prebuild sonrası izin/font denetimi
├── brand/                   # simge SVG kaynakları + üreticiler
└── ci-signing.js            # release/debug imza seçimi
```

---

## 6. Tasarım — Gece Radyosu v2

- **Zemin:** `#08090A` gece siyahı · yüzey `#141817` · çizgi `%7 beyaz`
- **Vurgu:** firuze `#35E0BF` · sıcak amber `#F0B478`
- **Tipografi:** Manrope (400–800) · ölçekli başlık/gövde/etiket
- **Motif:** eşmerkezli yankı halkaları, nefes alan küre, ince gradyanlar
- **Navigasyon:** 5 sekmeli alt bar + menü sayfası (hafıza, bildirim, telegram, ayarlar)
- **Erişilebilirlik:** en az 44 px dokunma hedefi, `accessibilityLabel`, `accessibilityRole`
- **Animasyon:** RN Animated (reanimated bağımlılığı yok) — düşük cihazlarda da akıcı

Kaçınılanlar: mor-mavi gradient, kart yağmuru, 9–10 px mikro yazılar, jenerik AI görünümü.

---

## 7. İmzalama (CI)

İki mod var, ikisi de otomatik:

| Durum | İmza | Sonuç |
|---|---|---|
| Secret yok | Expo debug keystore | kurulabilir **test APK** |
| `SIGNING_KEYSTORE_BASE64` + `SIGNING_PASSWORD` var | senin keystore’un | üretim APK’sı |

Keystore üretimi:

```bash
keytool -genkeypair -v -keystore yanki.keystore -alias yanki \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 yanki.keystore > yanki-base64.txt
```

GitHub → Settings → Secrets and variables → Actions:

- `SIGNING_KEYSTORE_BASE64` (tek satır, `MII…` ile başlar)
- `SIGNING_PASSWORD`
- `SIGNING_ALIAS` (opsiyonel, varsayılan `yanki`)

> Aynı keystore ile imzalanmayan APK, öncekinin **üzerine kurulamaz**. Yedekle.

---

## 8. Ortam değişkenleri

`.env.example` → `.env`:

| Değişken | Açıklama |
|---|---|
| `EXPO_PUBLIC_APIWRAPPER_URL` | `https://<SUNUCU>/v1/chat/completions` |
| `EXPO_PUBLIC_APIWRAPPER_KEY` | ApiWrapper erişim anahtarı |
| `EXPO_PUBLIC_MODEL_FAST` | `fast` |
| `EXPO_PUBLIC_MODEL_FLEET` | `fleet` |
| `EXPO_PUBLIC_MODEL_DEEP` | `deep` |
| `EXPO_PUBLIC_MODEL_WEB` | `web` |
| `EXPO_PUBLIC_TTS_RATE` | `1.0` |
| `EXPO_PUBLIC_TTS_PITCH` | `0.95` |

> **Güvenlik:** `EXPO_PUBLIC_*` değerleri APK’nın içine gömülür. Kişisel testte sorun
> değil; APK’yı paylaşacaksan anahtarı cihazda Ayarlar → API bölümünden gir ve build
> sırasında `.env`’e yazma. Kalıcı çözüm: küçük bir sunucu proxy’si.

---

## 9. Yol haritası

- ✅ Faz 1a — dokun-konuş, gece teması, TTS
- ✅ Faz 2–3 — SQLite geçmiş, hatırlatıcılar, hafıza + özet
- ✅ Faz 4–5 — Telegram, bildirim kutusu
- ✅ Faz 6–7 — araştırma ajanı, gözlemci, rutinler
- ✅ **Faz 8 (v1.1)** — yerel yönlendirme, akışlı yanıt, kota ölçer, premium arayüz, CI APK
- ✅ **v1.1.1** — ses çökmesi giderildi (yeni STT modülü), simge fontu gömüldü, ses seçimi
- ✅ **v1.2.0** — eksik native modül (boş ikonlar) giderildi, fontlar APK'ya gömüldü,
  ilk açılış izin/ses rehberi, Android 13/14 izin düzeltmeleri, yeni marka simgesi
- ⏳ Faz 9 — “Hey Yankı” (Porcupine) + kilitli ekran foreground servis
- ⏳ Faz 10 — gerçek Notification Listener servisi
- ⏳ Faz 11 — sunucu proxy + çok adımlı görev yöneticisi

---

## 10. Teknoloji

- **React Native / Expo SDK 52**, Expo Router 4, TypeScript strict
- **STT:** `expo-speech-recognition` (cihazın Google tanıyıcısı, TR/EN)
- **TTS:** `expo-speech` ile cihazda seçili Türkçe konuşma motoru kullanılır. Google veya ayrıca kurulan HayaiTTS seçilebilir; motor ve Türkçe ses paketi APK içinde değildir. Yerel bir ses seçilmesi çevrimdışı kullanım için gereklidir; bazı motorlar internete erişebilir. [Ayrıntılar](docs/AI-BAGLAM-VE-EDGE-TTS.md) · [Yerleşik motor araştırması](docs/SES-MOTORU-ARASTIRMASI.md)
- **Veri:** `expo-sqlite` (geçmiş, hafıza, kullanım) + `expo-secure-store` (anahtar, tercih)
- **UI:** RN Animated, LinearGradient, Manrope, Ionicons
- **CI:** GitHub Actions → imzalı APK + artifact + release (EAS yok)
