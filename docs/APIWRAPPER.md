# ApiWrapper — Dış İstek, Modeller ve Token

> Yankı'nın beyni. OpenAI uyumlu, otomatik yedeklemeli.

## Dışarıdan API İsteği

**Endpoint:**
```
POST https://<SUNUCU-ADRESİNİZ>/v1/chat/completions
Authorization: Bearer <APIWRAPPER_API_KEY>
Content-Type: application/json
```

> `APIWRAPPER_API_KEY` — ApiWrapper erişim anahtarıdır. Groq / NVIDIA / Cloudflare / Gemini / Exa anahtarlarından farklıdır. Anahtarları herkese açık mesajlara yazma.

**cURL örneği:**

```bash
curl -X POST "https://<SUNUCU-ADRESİNİZ>/v1/chat/completions" \
  -H "Authorization: Bearer <APIWRAPPER_API_KEY>" \
  -H "Content-Type: application/json" \
  -d '{
    "model": "fleet",
    "messages": [
      {"role": "user", "content": "Sorunuzu buraya yazın."}
    ],
    "stream": false
  }'
```

Modelleri listele:

```bash
curl "https://<SUNUCU-ADRESİNİZ>/v1/models" \
  -H "Authorization: Bearer <APIWRAPPER_API_KEY>"
```

**Lib kullanımı (Yankı):**

```ts
import { chatWithYanki } from '@/lib/apiwrapper';

const cevap = await chatWithYanki(
  [{ role: 'user', content: 'Bu akşam ne dinlesem?' }],
  { model: 'fast', temperature: 0.7, max_tokens: 1000 }
);
```

---

## Kullanılabilir Model Adları

| Model | Açıklama |
|-------|----------|
| `fleet` | **Varsayılan / genel** — Groq, NVIDIA, Cloudflare veya Gemini'den birine yönlendirilir |
| `fast` | **Hız öncelikli** — sesli sohbet, hızlı yanıtlar (Yankı varsayılanı) |
| `deep` | Derin analiz, uzun yanıt gerektiren işler |
| `code` | Kod yazma ve teknik inceleme |
| `vision` | Görsel analiz (multimodal, girdi gerekir) |
| `web` | Web araması + özet (Exa) — Exa sohbet modeli değildir |
| `max`, `max-auto`, `free`, `auto`, `default` | `fleet` için alternatif aliaslar |

---

## Yapılandırılmış Sağlayıcı Modelleri

| Sağlayıcı | Hesap 1 | Hesap 2 |
|-----------|---------|---------|
| **Groq ×2** | `openai/gpt-oss-120b` | `openai/gpt-oss-20b` |
| **NVIDIA ×2** | `meta/llama-3.3-70b-instruct` | `deepseek-ai/deepseek-v4-flash` |
| **Cloudflare ×2** | `@cf/zai-org/glm-4.7-flash` | `@cf/meta/llama-3.3-70b-instruct-fp8-fast` |
| **Gemini ×2** | `gemini-3.8-flash` | `gemini-3.5-flash-lite` |
| **Exa ×2** | Web araması — doğrudan sohbet değil | — |

---

## Tahmini Ortalama Token Kullanımı

Varsayım: **1 istek = 500 giriş + 1.000 yanıt = 1.500 token**

| Model | Token/istek |
|-------|-------------|
| Groq `gpt-oss-120b` | ~1.500 |
| Groq `gpt-oss-20b` | ~1.500 |
| NVIDIA `llama-3.3-70b` | ~1.500 |
| NVIDIA `deepseek-v4-flash` | ~1.500 |
| Cloudflare `glm-4.7-flash` | ~1.500 (neuron birimi de olabilir) |
| Cloudflare `llama-3.3-70b-fp8` | ~1.500 (neuron tüketimine bağlı) |
| Gemini `3.8-flash` | ~1.500 |
| Gemini `3.5-flash-lite` | ~1.500 |
| Exa | LLM token değil, arama kredisi |

**Hesaplama örnekleri (varsayımsal):**

- 10 istek ≈ 15.000 token
- 100 istek ≈ 150.000 token
- 1.000 istek ≈ 1.500.000 token

> Gerçek sayaçlar sağlayıcı panellerinden ölçülmeli.

---

## Çıktı Üst Sınırları

- **ApiWrapper ortak tavan:** `8.192` çıktı token/istek
- **NVIDIA tavanı:** `4.096` çıktı token/istek

Normal istekte model daha kısa yanıt verebilir. `max_tokens` düşükse tavan da düşer.

---

## Kota ve Toplam Kullanım

| Sağlayıcı | Not |
|-----------|-----|
| **Groq** | ~200.000 token/gün + 8.000 token/dk / hesap. 2 hesap ≈ 400.000 token/gün teorik (~266 istek @1.500). Garanti değil. |
| **NVIDIA** | Sabit günlük kota yok — kredi/panelden kontrol et |
| **Cloudflare** | ~10.000 neuron/gün/hesap ≈ 20.000 neuron/gün (token'la birebir değil) |
| **Gemini** | Proje/modele bağlı. İki anahtar aynı projeye bağlıysa bağımsız kota olmayabilir |
| **Exa** | Token değil, arama kredisi/adedi |

> Tüm kotaları tek “toplam token”a çevirmek mümkün değil — birimler farklı.

---

## İstekler Nasıl Dağıtılır?

- Groq, NVIDIA, Cloudflare, Gemini yuvaları kullanılır.
- Hata/kota → yanıt başlamamışsa başka sağlayıcı denenir.
- Yanıt başladıktan sonra iki model birleştirilmez.

**ApiWrapper yerel koruma sınırları (garantili kota değil):**

- Groq: **10 istek/dk/yuva**
- NVIDIA: **5 istek/dk/yuva**
- Cloudflare: **10 istek/dk/yuva**
- Gemini: **5 istek/dk/yuva**

Gerçek sağlayıcı limiti daha düşükse düşük olan geçerli olur.

---

*ApiWrapper kendinden hazır — Yankı direkt bağlanır.*
