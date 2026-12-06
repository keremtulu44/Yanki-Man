# Faz 5 + 6 — Bildirim Okuma + Araştırma Ajanı + Görsel Upgrade

## Faz 5: Bildirim Okuma (Notification Listener)
**Expo Go:** mock bildirimler (WhatsApp, Telegram, Gmail, SMS, IG) + gerçek zamanlı özet
**Native APK:** `BIND_NOTIFICATION_LISTENER_SERVICE` izni → `NotificationListenerService.java` (prebuild sonrası) → WhatsApp/SMS anlık

**Özellikler:**
- `lib/notifications.ts` → mock store + `subscribeNotifications`, `markRead`, `addMockNotification`, `summarizeNotifications` (fleet ile 4 madde özet)
- `NotificationCard` → app ikon renkli (WhatsApp yeşil vb), okunmadı glow, önemli badge, "Yankı'ya sor" + "okundu"
- `Bildirim` tab → unread/total, "Özetle" (fleet), "Hepsi okundu", mock ekle, listener izni kartı
- Native'e hazır: `isNotificationListenerEnabled()` / `requestPermission()` (native modül varsa)

## Faz 6: Araştırma Ajanı (web → deep)
**Akış:** `web (Exa)` → kaynaklar → `deep` sentez
- `lib/research.ts` → `createResearchJob(query)` → searching (web) → analyzing (deep) → done
- Web: `chatWithYanki({model:'web'})` ile Exa araması, kaynak URL'leri çıkar
- Deep: system prompt ile sentez, başlıklar, öneriler
- `ResearchCard` → timeline status (globe/layers/check), progress bar, web bulguları + kaynaklar, deep analizi

**UI:** `Araştır` tab → input + "Araştır" btn + hint + demo btn → job list (FlatList)

## Görsel Upgrade — Gece Radyosu
- **Zemin:** `bgGlow1` turkuaz 8% + `bgGlow2` amber 6% radial glow (absolute)
- **Header:** sıcak beyaz + muted, canlı/offline dot, ikon glow
- **Tab bar:** horizontal ScrollView, 6 tab, aktif firuze + shadow, badge'ler (okunmadı kırmızı)
- **Model pill:** canlı dot, TTS toggle ikon
- **Kartlar:** `surface` + `border` + `primaryGlow` vurgu, unread glow `#1E2422`, önemli amber border
- **MicButton:** yankı halkaları + scale anim, wave renkleri
- **Input:** rounded 14, backgroundWarm, border
- **Empty states:** ikon + metin + demo
- **Tipografi:** Türkçe karakter, geniş tracking, uppercase badge

**Test:**
```bash
npm install
npx expo start
# Bildirim → Özetle → Yankı özetliyor mu?
# Araştır → "2026 yapay zeka" → web→deep görüyor musun?
# Gece modu → glow'lar görünüyor mu?
```
