# Faz 7 — Gözlemci Ajan + Otomasyon Rutinleri

## Öz
> “Şunu takip et” → değişiklik olunca müziği kesip bildirir

Faz 7, Yankı'yı pasif asistanlıktan **aktif gözetmene** dönüştürür: periyodik izleme + zamanlı rutinler.

---

## 1) Takip Listesi (Watchlist)
**Model:** `watchlist` tablosu

| Alan | Tip | Açıklama |
|------|-----|----------|
| `query` | string | "dolar kuru", "hava Malatya", "X gündemi" |
| `source` | web/telegram/notification/custom | Kaynak |
| `intervalMinutes` | 15/30/60/1440 | Kontrol sıklığı |
| `lastValue` / `lastCheck` | string/timestamp | Son değer |
| `enabled` | bool | Açık/kapalı |
| `checkCount` / `changeCount` | int | İstatistik |

**Doğal dil:**
```ts
parseWatchCommand("doları takip et") → {query:"dolar", source:"web", interval:60}
"doları her 15 dakikada takip et" → interval 15
"telegram'da X'i izle" → source telegram
```

**Ekle:**
- Manuel: Gözlemci → "Takip" input → "dolar kuru" + ekle
- Sesli: "doları takip et" / "hava durumunu her saat izle"
- Hızlı çipler: dolar, hava, altın, X

---

## 2) Gözlemci Motoru (Observer Engine)
**Dosya:** `lib/observer.ts`

**Akış:**
1. `runAllChecks()` → aktif watch'ları filtrele (interval dolmuşsa)
2. `fetchCurrentValue(item)` → `ApiWrapper web` ile güncel değer sor: `Şu konunun GÜNCEL durumu...`
3. `didMeaningfullyChange(old, new)` → `fast` LLM'e sor: anlamlı değişiklik mi? (string compare değil, anlamsal)
4. `saveObservationLog()` → `observation_logs` → `updateWatchAfterCheck()`
5. **Değiştiyse alert:**
   - `Notifications.scheduleNotificationAsync` → 👁️ başlık
   - `speak()` → müziği kesip TTS (rate 1.1, TR)
   - `Telegram` → varsa `sendTelegramMessage()`

**Polling:**
- `startObserverPolling(5dk)` → her 5dk `runAllChecks()`, ilk 10sn sonra
- Rate limit: her check arası 1sn
- `getObserverStats()` → total/active/alerts/lastCheck

**Görsel:**
- `ObserverRadar` → 160px radar, 3 halka (15%/25%/40% opacity), dönen sweep (2.5sn), merkez radio, pulse (1.2sn), alert badge
- Stats: aktif/total/uyarı, hint "Tarıyor..."

---

## 3) Otomasyon Rutinleri (Automation)
**Model:** `routines` tablosu

| Alan | Tip |
|------|-----|
| `trigger` | {type: 'time'|'interval'|'watch'|'event', time, intervalMinutes, watchId, event} |
| `actions` | [{type:'notify'|'speak'|'summary'|'research'|'telegram', content}] |
| `enabled` | bool |
| `lastRun` / `nextRun` / `runCount` | int |

**Varsayılan 4 rutin (`ensureDefaultRoutines`):**
- **Akşam Özeti** 20:00 → `summary` (günün özeti, fleet)
- **Sabah Brifingi** 08:00 → `summary` (hava+hatırlatıcı)
- **Odak Asistanı** 30dk interval → `notify` (17-22 aktif saat kontrolü)
- **Haftalık Hafıza** Pazar 21:00 (kapalı) → `summary`

**Motor:** `lib/automation.ts`
- `shouldRunRoutine()` → time ise `HH:MM` eşleşme + lastRun bugün değil, interval ise `nextRun <= now`
- `executeActions()` → sırayla notify/speak/summary/research/telegram
  - summary: son 10 chat + 10 memory → fleet ile özet → bildirim
  - research: `createResearchJob()`
- `evaluateRoutines()` → her 60sn `startRoutinePolling()` çağırır, tetiklenenleri çalıştır + `updateRoutineAfterRun()`
- `parseRoutineCommand("her akşam 20:00'da özetle rutin")` → trigger time 20:00

**UI:**
- `RoutineCard` → ikon renk (aktif primary), trigger pill (🕗 20:00 / ⏱ 30dk), sıradaki, runCount, action pill'ler, toggle + play + del
- Gözlemci tab → Rutinler bölümü + "+ Ekle" (prompt)

---

## 4) Gözlem Günlüğü
**Model:** `observation_logs`

Her check → log (changed true/false). `changed=true` olanlar uyarı.

**UI:** `ObserverLogItem` → dot (warning/checkmark), query + time, summary (alert koyu), value preview. Ayrı bölüm: "Gözlem Günlüğü (30)" + "Uyarılar (n)"

---

## 5) Entegrasyon
- **Sohbet:** `handleSend` → `parseWatchCommand` önce, `parseRoutineCommand` sonra, `isReminderIntent`, sonra normal chat
- **TTS/Bildirim/Telegram:** her alert 3 kanala
- **Storage:** 3 yeni tablo + index, `ensureDefaultRoutines()` ilk açılışta
- **Tabs:** 7 tab scrollable → `chat|observer|reminders|research|notifications|memory|telegram` (Gözlemci 2. sırada, en görünür)

---

## 6) Görsel Detay (Gece Radyosu)
- Radar anim: `Animated.loop` rotate 2.5sn linear, pulse 1.2sn out
- Halkalar: 160/120/80px, opacity 0.15/0.25/0.4, sweep 80×2px
- Kartlar: `surface` + `border` + `primaryGlow` alert, toggle switch, quick chips
- Tipografi: 11px uppercase trigger, 10px time, 9px action pill
- Boş durumlar: scan ikonu + hint

---

## Test
```bash
npx expo start
# "dolar kuru takip et" → Gözlemci → 1 aktif?
# Şimdi tara → log oluştu mu?
# Her 15 dk takip → interval değişiyor mu?
# 20:00 rutinini 1dk sonraya ayarla → tetikleniyor mu?
# Uyarı → bildirim + TTS + Telegram?
```

---

## Sonraki
- Faz 8: Finans botu API (gerçek kur/fiyat feed)
- Faz 8+ Native: `NotificationListenerService.java` + `ForegroundService` 17-22
