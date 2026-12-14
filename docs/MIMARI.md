# Yankı — Yönlendirme Mimarisi ve Kota Gerçeği

> Soru: “Her mesajda önce bir yönetici modele sorup ‘web mi, kısa cevap mı, derin mi’ diye
> karar verdirsek süreç çok uzar mı?”
>
> Kısa cevap: **Evet, uzar.** Yönetici fikri doğru, ama yöneticinin **LLM olması** gerekmiyor.
> Yankı v1.1’de yönlendirme yerel, deterministik ve sıfır ek istekle çalışıyor.

---

## 1. Elimizdeki kaynaklar

| Sağlayıcı | Hesap | Model | Ölçüm birimi | Not |
|---|---|---|---|---|
| Groq | 2 | gpt-oss-120b / gpt-oss-20b | token | ~200k token/gün/hesap (depo notu) |
| NVIDIA | 2 | llama-3.3-70b / deepseek-v4-flash | kredi | sabit günlük token kotası belirtilmedi |
| Cloudflare | 2 | glm-4.7-flash / llama-3.3-70b-fp8 | neuron | ~10k neuron/gün/hesap |
| Gemini | 2 | gemini-3.8-flash / 3.5-flash-lite | proje kotası | iki anahtar aynı projede olabilir |
| Exa | 2 | — (arama) | arama kredisi | sohbet modeli değil |

ApiWrapper’ın yerel koruma sınırları: **Groq 10, NVIDIA 5, Cloudflare 10, Gemini 5 istek/dk/yuva.**

Bu birimler birbirine birebir çevrilemez (token ≠ neuron ≠ proje kotası ≠ arama kredisi).
Bu yüzden “toplam kaç istek atabilirim?” sorusunun tek doğru cevabı yok; **en dar darboğaz**
genelde Groq’un günlük tokenı ve dakikalık istek sınırıdır.

### İstek bütçesi (dokümandaki varsayımla)

Bir istek ≈ 500 giriş + 1.000 yanıt = **1.500 token**.

```
400.000 token/gün ÷ 1.500 token/istek ≈ 266 istek/gün
```

Bu, **tüm uygulamanın** günlük bütçesi: sohbet + gözlemci + rutinler + araştırma + özetler.

---

## 2. “Her istekte yönetici model” ne yapar?

| Etki | Sonuç |
|---|---|
| İstek sayısı | 1 → 2 (kapasite ~266 → ~133 etkileşim/gün) |
| Gecikme | +0,6–1,3 sn (ilk token 0,3–1,0 sn + ağ turu 0,2–0,4 sn) |
| Dakikalık sınır | Yönetici de aynı 8 yuvayı tüketir; 429 + yeniden deneme riski |
| Kazanç | Belirsiz ifadelerde biraz daha isabetli model seçimi |

Sesli asistanın değeri “soruyu söyle, 1–2 saniyede cevap al”dır. 1,5 sn’lik cevabı
2,8 sn’ye çıkarmak, kazanılan isabetten daha pahalı.

---

## 3. Uygulanan tasarım (v1.1)

```
ses/metin
   │
   ▼
[1] Yerel router  (lib/router.ts)          ← 0 ms, 0 istek
   │   • açık komutlar (/web, /araştır, “kod yaz”)
   │   • niyet sinyalleri (kelime sınırıyla eşleşme)
   │   • devam sorusu → önceki modeli koru
   │   • “önce kısa” ilkesi (quick/general)
   ▼
[2] Sohbet yanıt önbelleği KAPALI
   │   aynı soru değişen geçmiş ve yerel veriye farklı cevap gerektirebilir
   ▼
[3] Hafıza bağlamı (lib/memory.ts)
   │   light modda 4 mesaj + 2 anı (daha az ön-token → daha hızlı ilk kelime)
   ▼
[4] TEK API çağrısı (lib/apiwrapper.ts)
   │   akış (SSE) varsa kelime kelime; yoksa otomatik akışsız
   │   zaman aşımı, 429/5xx geri çekilme, model düşürme
   ▼
[5] “Detaylandır” (opsiyonel, kullanıcı isterse)  ← 1 istek
```

### Niyet → model tablosu

| Niyet | Model | Çıktı sınırı | Detay düğmesi | Tahmini gecikme |
|---|---|---|---|---|
| quick (selam, kısa soru) | `fast` | 220 token | ✅ | ~1 sn |
| general (varsayılan) | `fleet` | 520 token | ✅ | ~1–2 sn |
| web (somut canlı fiyat, hava, haber, kur; açık “araştır”) | `web` (Exa + LLM) | 900 token | ✅ | ~2–4 sn |
| deep (analiz, karşılaştır, plan; araştırma komutu olmadan) | `deep` | 2.200 token | — | ~4–8 sn |
| code (hata, fonksiyon) | `code` | 1.600 token | — | ~2–4 sn |
| personal (“hatırlıyor musun”, kişisel plan) | `fleet` + hafıza | 450 token | ✅ | ~1–2 sn |
| local (saat/tarih) | `local` (API yok) | 0 | — | 0 sn |

Kurallar `lib/router.ts` içinde; davranış `npm run test:router` ve `npm run test:web-routing` ile doğrulanıyor. İkinci test 20 gerçekçi Türkçe isteğin rota/API alias, ekran ve TTS çıktısını mock sağlayıcıyla denetler. Web, `web` dışında modele düşmez; JSON yanıtı tek seferde işlenir.
Kritik ayrıntı: kısa kelimeler **kelime sınırıyla** aranır — yoksa “bugün” içindeki “bug”
yüzünden her güncel soru kod moduna düşer (v1.0’da bu hata vardı, test yakaladı).

### Neden tek çağrı yeterli?

- ApiWrapper’ın `fleet` modeli zaten sağlayıcılar arasında yönlendirme yapıyor; ikinci bir
  model çağırmak aynı işi iki kez yapmak olur.
- `web` modeli Exa aramasını **kendi içinde** yapıp özetliyor: ayrı “önce web’e bak” turu gerekmez.
- `deep` modeli uzun analizi tek yanıtta üretiyor.

---

## 4. Kotayı gerçekten ne tüketiyordu?

v1.0’daki en büyük sorun yönlendirme değil, **gözlemci polling’iydi**:

```
5 dakikada bir tarama → günde 288 tarama
her tarama: web isteği + değişim karşılaştırması (fast) = 2 istek
→ günde ~576 istek  (266 istek/gün varsayımının 2 katı)
```

v1.1’de:

- Taban tarama aralığı **30 dakika** (`MIN_OBSERVER_MINUTES`), varsayılan 30, seçenek 30/60/120.
- Uygulama arka plandayken polling durur (`AppState`).
- Değişim karşılaştırması önce **yerel benzerlik** ile yapılır; LLM’e yalnızca sınırda
  (%72–%96 benzer) durumlarda sorulur. Çoğu kontrolde 0 ek istek.
- Sohbet yanıtları artık yalnız soru metnine göre önbelleklenmez; bağlam değişebilir.
- “Önce kısa” ilkesi çıktı tokenını düşürür (220 vs 1.000), aynı kotayla daha çok soru.

Kaba hesap: 8 saatlik kullanımda 30 dk aralık = 16 tarama × ~1,2 istek ≈ 19 istek
(eski ayarda ~96 tarama × 2 = 192 istek).

---

## 5. Ölçüm ve doğrulama

- **Kota sayacı:** her istek `usage` tablosuna yazılır (model, gecikme, token, hata).
  Ayarlar → *Bugünkü kullanım*: istek, tahmini token, hata, son yanıt süresi, 400k bütçe çubuğu.
- **Yetenek testi:** Ayarlar → *Bağlantıyı test et*; `/v1/models` + iki minik istek ile
  **streaming var mı, `usage` alanı var mı, gecikme kaç ms** ölçer. Bu bilgi tahmin yerine
  gerçek token sayımı sağlar.
- **Router testleri:** `npm run test:router` (CI’da her push’ta çalışır).

---

## 6. Sıradaki adımlar (bilinçli olarak yapılmayanlar)

1. **Gecelik öğrenme:** gün içi yönlendirme kararlarını logla, gece tek `deep` çağrısıyla
   “hangi sorular yanlış yönlendi” analizi yap ve kelime tablosunu güncelle. Mesaj başına
   maliyet yok, günde 1 istek.
2. **Proxy:** API anahtarı şu an APK’nın içinde (`EXPO_PUBLIC_*`). Kişisel testte sorun değil;
   APK’yı dağıtacaksan küçük bir sunucu proxy’si (anahtar sunucuda, cihazda sadece oturum
   token’ı) gerekir.
3. **Sunucu tarafı streaming + usage:** ApiWrapper SSE ve `usage` döndürüyorsa uygulama
   otomatik kullanır (kod hazır, `probeApiCapabilities` ile doğrulanır).
4. **Çok adımlı görevler:** “şunu takip et + her akşam özetle” gibi birleşik istekler için
   yönetici model ancak **nadir** durumlarda (günde birkaç kez) devreye alınmalı.

Güncel kişisel bağlam sınırları ve cihaz TTS değerlendirmesi: [AI bağlamı ve cihaz TTS](AI-BAGLAM-VE-EDGE-TTS.md).
