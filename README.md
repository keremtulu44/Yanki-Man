# 🔔 YANKI — Gece Radyosu

> Kulaklıkla çalışan kişisel AI asistanı. Eller serbest, müzik dinlerken, yürürken, otururken.

```
Aktif saatler: 17:00 - 22:00
Uyandırma: "Hey Yankı" (Faz 1b) + Dokun-Konuş (Faz 1a ✅)
Dil: TR + EN karışık
Tema: Koyu — Gece Radyosu · turkuaz vurgu
```

---

## 1. Ne yapar?

- **Anlık cevap:** Sor → hızlı bilgi (fast/fleet)
- **Takip:** "Şunu takip et" → değişiklik olunca müziği kesip bildirir (Faz 3+)
- **Veri okuma:** Hazır verileri kulaklıkta sesli okur
- **Hatırlatma:** Zamanlanmış işler (Faz 2)
- **Uzun araştırma:** Gerektiğinde deep + web (Exa) ile derin analiz

Yankı bir sohbet botu değil — **takip eden ve bildiren** asistandır.

---

## 2. Hızlı Başlat

```bash
# Klonla
git clone https://github.com/keremtulu44/Yanki-Man.git
cd Yanki-Man

# Paketleri kur
npm install

# .env doldur (private repo → anahtar commit edilebilir)
cp .env.example .env
# EXPO_PUBLIC_APIWRAPPER_URL ve KEY'i gir

# Çalıştır (Expo Go veya emulator)
npm start
# → QR'ı Expo Go ile okut
```

### Android APK (CI)

- `main`'e push → GitHub Actions otomatik APK üretir → **Artifacts**'ten indir
- Tag `v1.0.0` → Release'e APK eklenir → telefondan doğrudan kur

Versiyon artırmak için `app.json` → `version` ve `android.versionCode` artır.

---

## 3. ApiWrapper

OpenAI uyumlu endpoint:

```bash
curl -X POST "https://<SUNUCU-ADRESİNİZ>/v1/chat/completions" \
  -H "Authorization: Bearer <APIWRAPPER_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "fast",
    "messages": [{"role":"user","content":"Merhaba Yankı"}],
    "stream": false
  }'
```

### Modeller

| Model | Ne için | Arkası |
|-------|---------|--------|
| `fast` | Sesli sohbet, hızlı yanıt — **varsayılan** | Hız öncelikli |
| `fleet` | Genel sohbet, default | Groq / NVIDIA / CF / Gemini'den biri |
| `deep` | Araştırma, karar desteği | Uzun context |
| `web` | Web araması + özet | Exa → fleet ile özet |
| `code` | Kod üretimi | İleride |
| `vision` | Görsel analiz | İleride |
| `max` / `free` / `auto` | `fleet` aliasları | — |

Sağlayıcı dağılımı (otomatik yedeklemeli):

- **Groq ×2** — `openai/gpt-oss-120b` + `openai/gpt-oss-20b` · 10 req/dk/yuva · ~200k token/gün/yuva
- **NVIDIA ×2** — `meta/llama-3.3-70b` + `deepseek-v4-flash` · 5 req/dk · 4.096 max çıktı token
- **Cloudflare ×2** — `zai/glm-4.7-flash` + `llama-3.3-70b-fp8` · 10 req/dk · neuron kotası
- **Gemini ×2** — `gemini-3.8-flash` + `3.5-flash-lite` · 5 req/dk
- **Exa ×2** — arama kredisi (LLM token değil)

> Hata/kota durumunda yanıt başlamamışsa başka sağlayıcı denenir. Yanıt başladıktan sonra birleştirilmez.

### Token

- Varsayım: **1 istek ≈ 1.500 token** (500 giriş + 1.000 yanıt)
- Çıktı tavanı: **8.192 token** (NVIDIA'da 4.096)
- 100 istek ≈ 150k token · 1.000 istek ≈ 1.5M token (planlama sayısı, sayaçtan doğrula)

---

## 4. Proje Yapısı (Faz 1a)

```
yanki/
├── .github/workflows/build-apk.yml   # CI → APK
├── app/
│   ├── _layout.tsx                   # Expo Router layout (dark statusbar)
│   └── index.tsx                     # Ana ekran: Dokun-Konuş
├── components/
│   ├── MicButton.tsx                 # Yankı halkaları animasyonu
│   ├── Waveform.tsx                  # Ses dalga formu
│   ├── ChatBubble.tsx
│   └── YankiHeader.tsx
├── lib/
│   ├── apiwrapper.ts                 # OpenAI uyumlu client
│   ├── speech.ts                     # Android SpeechRecognizer (Voice)
│   ├── tts.ts                        # Android TTS (expo-speech, erkek sesi)
│   ├── storage.ts                    # SQLite + SecureStore (Faz 2 hazır)
│   ├── theme.ts                      # Gece Radyosu renkleri
│   └── types.ts
├── assets/                           # icon / splash / adaptive-icon
├── app.json                          # Expo config (com.yanki.app)
├── package.json
├── .env.example
└── .env                              # private repo → commit edilebilir
```

---

## 5. Tasarım — Gece Radyosu

- **Zemin:** sıcak koyu antrasit `#141413` (soğuk siyah değil)
- **Vurgu:** turkuaz / firuze `#2DD4BF`
- **Metin:** sıcak beyaz `#F5F3ED` · muted `#9A9590`
- **Motif:** eşmerkezli yankı halkaları + ses dalga formu
- **Tipografi:** System (TR karakter destekli), geniş harf aralığı başlık
- **His:** özenle tasarlanmış radyo — jenerik AI değil

Kaçınılanlar: mor-mavi gradient, kart yağmuru, Inter/Roboto default, jenerik düzen.

---

## 6. Keystore (kritik)

> Aynı keystore ile imzalanmayan APK **üzerine kurulamaz**.

```bash
keytool -genkeypair -v -keystore yanki.keystore -alias yanki -keyalg RSA -keysize 2048 -validity 10000
# şifreleri NOT ET

# Base64'e çevir (Linux/Mac)
base64 -w 0 yanki.keystore > yanki-keystore-base64.txt
# Windows PowerShell:
# [Convert]::ToBase64String([IO.File]::ReadAllBytes("yanki.keystore")) > yanki-keystore-base64.txt
```

GitHub → Settings → Secrets → Actions:

- `KEYSTORE_BASE64` · `KEYSTORE_PASSWORD` · `KEY_ALIAS=yanki` · `KEY_PASSWORD`

Yedekle: USB + şifre yöneticisi. Kaybedersen güncelleme yapamazsın.

---

## 7. Yol Haritası

- ✅ **Faz 1a:** Dokun-Konuş + koyu tema + dalga formu + TTS (bu branch)
- ⏳ **Faz 1b:** "Hey Yankı" (Porcupine) + kilitli ekran + foreground service 17-22
- ⏳ **Faz 2:** SQLite geçmiş + hatırlatıcılar
- ⏳ **Faz 3:** Akıllı hafıza (özet + arama)
- ⏳ **Faz 4:** Telegram botu
- ⏳ **Faz 5:** Notification Listener (WhatsApp/SMS okuma)
- ⏳ **Faz 6:** Araştırma ajanı (web + deep)
- ⏳ **Faz 7:** Gözlemci + otomasyon
- ⏳ **Faz 8:** Finans botu

---

## 8. Teknoloji

- Mobil: **React Native (Expo SDK 52, Expo Router 4)**
- STT: **Android SpeechRecognizer** (`@react-native-voice/voice`, TR/EN)
- TTS: **Android TextToSpeech** (`expo-speech`, erkek sesi)
- Veri: **SQLite** (`expo-sqlite`, yerel — internetsiz geçmiş)
- Build: **GitHub Actions CI → APK** (EAS yok)
- Maliyet: kişisel kullanımda neredeyse sıfır (native ses + Actions ücretsiz)

---

## 9. Ortam Değişkenleri

`.env.example` → `.env`:

| Değişken | Açıklama |
|----------|----------|
| `EXPO_PUBLIC_APIWRAPPER_URL` | `https://<SUNUCU>/v1/chat/completions` |
| `EXPO_PUBLIC_APIWRAPPER_KEY` | `Bearer <APIWRAPPER_API_KEY>` |
| `EXPO_PUBLIC_MODEL_FAST` | `fast` (varsayılan) |
| `EXPO_PUBLIC_MODEL_FLEET` | `fleet` |
| `EXPO_PUBLIC_MODEL_DEEP` | `deep` |
| `EXPO_PUBLIC_TTS_RATE` | `1.0` |
| `EXPO_PUBLIC_TTS_PITCH` | `0.95` (erkek için hafif düşük) |

Bu repo **private ve tek kullanıcı** olduğu için `.env` commit edilebilir — `.gitignore` bilerek `.env`'i ignore etmiyor.

---

## 10. Lisans

Kişisel kullanım. Keystore ve API anahtarlarını paylaşma.

— 6 Aralık 2026 · Yankı v1.0.0 (Faz 1a)
