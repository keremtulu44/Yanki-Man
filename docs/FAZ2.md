# Yankı Faz 2 — Sohbet Geçmişi + Hatırlatıcılar

## Ne geldi?

### 1) Sohbet Geçmişi (SQLite, kalıcı)
- Tüm mesajlar `yanki.db` → `chats` tablosuna yazılıyor (`saveChatMessage`)
- App açılışında `getChatHistory(200)` ile yükleniyor — **internetsiz de görünür**
- Arama: `SearchBar` → anlık filtre (`content LIKE %query%`)
- Sayaç: header tabında `chatCount`, temizle → `clearHistory()`
- `app.json` versionCode 1→2

**Tablo:**
```sql
chats(id TEXT PK, role TEXT, content TEXT, model TEXT, createdAt INTEGER)
reminders(id TEXT PK, text TEXT, dueAt INTEGER, done INTEGER, createdAt INTEGER, notificationId TEXT)
```

### 2) Hatırlatıcılar (SQLite + Notifications)
- **Doğal dil TR:** `parseReminderTime` destekler:
  - `10 dakika sonra`, `2 saat sonra`
  - `yarın 14:30`, `bugün 18:00`, `yarın sabah 9`
  - `15:30'da`, `sabah 8:00`
- **Niyet algılama:** `isReminderIntent` → "hatırlat" içerirse otomatik hatırlatıcı kurar, normal sohbete düşmez
- **Bildirim:** `expo-notifications` → `scheduleNotificationAsync` ile tam zamanında, `POST_NOTIFICATIONS` izni, Android channel `yanki-reminders`
- **UI:** Tab `Sohbet | Hatırlatıcılar`, `ReminderInput` + quick chips (10dk/1sa/yarın), `ReminderCard` (check/done, overdue kırmızı, badge + relative)
- **Yönetim:** toggle done, sil (bildirim iptal), `clearDoneReminders`, overdue her 60sn kontrol

**Akış:**
```
Kullanıcı: "Yarın 09:00 toplantıyı hatırlat"    → isReminderIntent true
→ parseReminderTime → dueAt = yarın 09:00
→ createReminder → saveReminder + scheduleNotification
→ addMessage "✅ Hatırlatıcı kuruldu" + TTS
```

### 3) Teknik
- `package.json` +3: `expo-notifications ~0.28.19`, `expo-device ~7.0.3`, `expo-background-fetch ~13.0.1`, `date-fns`
- `app.json`: `POST_NOTIFICATIONS`, `USE_EXACT_ALARM`, `SCHEDULE_EXACT_ALARM` + `expo-notifications` plugin
- `_layout.tsx`: `requestNotificationPermissions()` mountta
- `storage.ts`: full CRUD + indexler + arama
- `reminders.ts`: handler, parser, scheduler
- `index.tsx`: tab bar, history load, search, reminder entegrasyonu

## Test
```bash
npm install
npx expo start
# 1) Sohbet et → kapat aç → geçmiş duruyor mu?
# 2) "10 dakika sonra test" yaz → Hatırlatıcılar tabında gör → 10dk sonra bildirim?
# 3) Arama: bir mesajdaki kelimeyi ara
# 4) Uçak modu → geçmiş görünüyor mu?
```

## Sonraki: Faz 3 Akıllı Hafıza (özet + arama)
