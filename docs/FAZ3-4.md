# Faz 3 + 4 — Akıllı Hafıza + Telegram

## Faz 3: Akıllı Hafıza
**Amaç:** Token tasarrufu + uzun sohbetlerde bağlamı kaybetmeme

**Yapı:**
- `memories` tablosu: önemli bilgiler ("adım Kerem", "kahveyi sade severim") → `extractAndSaveMemory()` her mesajda tetiklenir
- `summaries` tablosu: 40 mesaj birikince `maybeSummarize()` → fleet ile 3-5 madde özet, `summaries`e kaydet
- `buildSmartContext()` → her soruda:
  1. İlgili memory'ler (keyword arama)
  2. Son 2 özet
  3. Son 15 ham mesaj
  4. İlgili geçmiş (keyword)

**Token kazancı:** 200 mesaj → 15 ham + 2 özet + 5 memory ≈ 800 token vs 200*~50=10k token

**UI:** `Hafıza` tab → memory kartlar + özet kartlar + "Özetle" butonu + arama

---

## Faz 4: Telegram Botu
**Mevcut sistem:** ApiWrapper zaten Telegram ile çalışıyor, Yankees entegre

**Yapı:**
- `lib/telegram.ts` → `getTelegramConfig()` (SecureStore), `sendTelegramMessage()`, `testTelegramConnection()`, `startTelegramPolling()` (15sn getUpdates)
- Polling: inbound Telegram mesajı → Yankı'ya sor (fleet) → outbound yanıt → SQLite'e kaydet (`[Telegram]`)
- Outbound: her Yankı yanıtı + hatırlatıcı → `sendTelegramMessage()` (varsa)
- `telegram_queue` tablosu (offline sync için, ileride)

**Kurulum:**
1. @BotFather → /newbot → token
2. Botuna mesaj at → `https://api.telegram.org/bot<TOKEN>/getUpdates` → `chat.id`
3. App → Telegram tab → token+id yapıştır → Kaydet → Test

**Güvenlik:** Token SecureStore'da, `.env` değil

---

## Teknik
- `storage.ts` +2 tablo + indexes
- `memory.ts` + `telegram.ts`
- `app.json` versionCode 2→3
- `components/MemoryCard`, `TelegramSettings`
- `_layout` polling başlatır

**Test:**
```bash
npx expo start
# "adım Faruk hatırla" → Hafıza tabında gör?
# 50 mesaj at → Özetle → özet oluştu mu?
# Telegram token ekle → Telegram'dan "merhaba" → Yankı cevap veriyor mu?
```
