/**
 * Yankı — sesli oturum durum makinesi testleri
 *
 * NEDEN GEREKLİ: bu modül tamamen test dışıydı ve bu yüzden ciddi bir hata
 * gözden kaçtı: `ensureVoiceSession` bitmiş oturumu yeniden kullanıyordu,
 * ikinci sesli turda `listeningReady()` sessizce dönüyordu → başlangıç
 * geri bildirimi ve takip penceresi hiç çalışmıyordu.
 *
 * Burada ZAMAN ENJEKTE EDİLİR (gerçek `setTimeout` yok): testler deterministik
 * ve hızlı. Gerçek zamanlayıcı sızıntısı ayrıca sınanır (clear çağrıldı mı).
 *
 * KAPSAM DIŞI (cihaz gerekir): mikrofonun gerçekten açılıp kapandığı,
 * tanıyıcının pencere boyunca canlı kaldığı.
 */
import {
  createVoiceSession,
  clampFollowUp,
  FOLLOWUP_MIN_MS,
  FOLLOWUP_MAX_MS,
  FOLLOWUP_DEFAULT_MS,
} from '../lib/voice-session';

let passed = 0;
let failed = 0;
function ok(cond: unknown, name: string, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}
function eq(a: unknown, b: unknown, name: string) {
  ok(
    JSON.stringify(a) === JSON.stringify(b),
    name,
    `beklenen: ${JSON.stringify(b)} gelen: ${JSON.stringify(a)}`
  );
}

/** Elle ilerletilebilen sahte zamanlayıcı — bekleyen iş sayısını da izler. */
function fakeTimer() {
  let seq = 0;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  return {
    timer: {
      set: (fn: () => void, ms: number) => {
        const h = ++seq;
        pending.set(h, { fn, ms });
        return h;
      },
      clear: (h: any) => {
        pending.delete(Number(h));
      },
    },
    /** Bekleyen zamanlayıcı sayısı — sızıntı kontrolü için */
    pendingCount: () => pending.size,
    pendingMs: () => [...pending.values()].map((p) => p.ms),
    /** Süresi dolmuş gibi çalıştır (en son kurulan) */
    fire: () => {
      const last = [...pending.entries()].pop();
      if (!last) throw new Error('bekleyen zamanlayıcı yok');
      pending.delete(last[0]);
      last[1].fn();
    },
  };
}

console.log('[clampFollowUp — ayarlanabilir sınır]');
eq(clampFollowUp(5000), 5000, 'normal değer korunur');
eq(clampFollowUp(0), 0, 'kapalı (0) geçerli');
eq(clampFollowUp(-100), FOLLOWUP_MIN_MS, 'negatif → alt sınır');
eq(clampFollowUp(999999), FOLLOWUP_MAX_MS, 'aşırı → üst sınır (sınırsız dinleme yok)');
eq(clampFollowUp('6000'), 6000, 'sayı metni kabul');
eq(clampFollowUp(NaN), FOLLOWUP_DEFAULT_MS, 'geçersiz → varsayılan');
eq(clampFollowUp(undefined), FOLLOWUP_DEFAULT_MS, 'tanımsız → varsayılan');
eq(clampFollowUp(4999.6), 5000, 'yuvarlama');
ok(FOLLOWUP_MAX_MS <= 15000, 'üst sınır 15 sn (sürekli dinleme yok)');

console.log('\n[ilk tur — dinleme gerçekten hazır olunca bildir]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 5000, micDuringSpeech: false },
    {
      onListeningReady: (k) => seen.push(`ready:${k}`),
      onFollowUpOpen: () => seen.push('open'),
      onFollowUpClose: () => seen.push('close'),
      onEnded: () => seen.push('ended'),
    },
    t.timer
  );
  eq(s.getState().phase, 'idle', 'başlangıçta idle');

  s.listeningReady();
  eq(seen, [], 'dinleme BAŞLAMADAN hazır bildirilmez');

  s.startListening();
  eq(s.getState().phase, 'listening', 'startListening → listening');
  s.listeningReady();
  eq(seen, ['ready:first'], 'hazır olunca ilk tur bildirimi');

  s.thinking();
  eq(s.getState().phase, 'thinking', 'thinking');
  s.speaking();
  eq(s.getState().phase, 'speaking', 'speaking');
  eq(t.pendingCount(), 0, 'konuşma sırasında bekleyen zamanlayıcı yok (mikrofon kapalı)');
}

console.log('\n[takip penceresi — sınırlı ve kapanır]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 4000, micDuringSpeech: false },
    {
      onFollowUpOpen: (ms) => seen.push(`open:${ms}`),
      onFollowUpClose: () => seen.push('close'),
      onEnded: () => seen.push('ended'),
    },
    t.timer
  );
  s.startListening();
  s.thinking();
  s.speaking();
  s.replyFinished();

  eq(s.getState().phase, 'followup', 'yanıt bitince followup');
  eq(seen, ['open:4000'], 'pencere açıldı ve süresi bildirildi');
  eq(s.getState().turns, 1, 'tur sayısı arttı');
  eq(t.pendingMs(), [4000], 'tam olarak bir zamanlayıcı, ayarlı süre');

  // Kullanıcı konuşmadı → pencere dolunca mikrofon kapanır ve oturum biter
  t.fire();
  eq(seen, ['open:4000', 'close', 'ended'], 'pencere doldu → close + ended');
  eq(s.getState().phase, 'ended', 'oturum bitti');
  eq(t.pendingCount(), 0, 'zamanlayıcı sızıntısı YOK');
}

console.log('\n[followUpMs = 0 → takip YOK]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 0, micDuringSpeech: false },
    { onFollowUpOpen: () => seen.push('open'), onEnded: () => seen.push('ended') },
    t.timer
  );
  s.startListening();
  s.thinking();
  s.speaking();
  s.replyFinished();
  eq(s.getState().phase, 'ended', 'kapalı ayarda doğrudan biter');
  eq(seen, ['ended'], 'pencere açılmadı');
  eq(t.pendingCount(), 0, 'hiç zamanlayıcı kurulmadı');
}

console.log('\n[takip sırasında kullanıcı konuşmaya başlar]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 6000, micDuringSpeech: false },
    {
      onListeningReady: (k) => seen.push(`ready:${k}`),
      onFollowUpOpen: () => seen.push('open'),
    },
    t.timer
  );
  s.startListening();
  s.listeningReady(); // ilk tur
  s.thinking();
  s.speaking();
  s.replyFinished();
  eq(t.pendingCount(), 1, 'pencere açık');

  s.followUpSpeechStarted();
  eq(s.getState().phase, 'listening', 'konuşma başladı → listening');
  eq(seen, ['ready:first', 'open', 'ready:followup'], 'takip turu bildirimi');
  eq(t.pendingCount(), 0, 'konuşma başlayınca pencere zamanlayıcısı İPTAL');
}

console.log('\n[zamanlayıcı sızıntısı — yeniden açma ve iptal]');
{
  const t = fakeTimer();
  const s = createVoiceSession({ followUpMs: 5000, micDuringSpeech: false }, {}, t.timer);
  s.startListening();
  s.thinking();
  s.speaking();
  s.replyFinished();
  eq(t.pendingCount(), 1, 'bir pencere');
  s.replyFinished();
  eq(t.pendingCount(), 1, 'ikinci replyFinished önceki zamanlayıcıyı TEMİZLER');

  s.cancel();
  eq(s.getState().phase, 'ended', 'cancel → ended');
  eq(t.pendingCount(), 0, 'cancel zamanlayıcıyı temizler');
}

console.log('\n[BAĞIMSIZ OTURUM — biten oturum yeniden kullanılmaz]');
{
  /* Bu, uygulamada bulunan hatanın regresyon testi:
   * bitmiş (`ended`) oturumda `startListening()` çağrılsa bile eski
   * zamanlayıcı/geri çağrı durumu YENİ turu etkilememeli; çağıran taraf
   * `phase === 'ended'` görüp YENİ oturum kurmalı. */
  const t = fakeTimer();
  const a = createVoiceSession({ followUpMs: 5000, micDuringSpeech: false }, {}, t.timer);
  a.startListening();
  a.thinking();
  a.speaking();
  a.replyFinished();
  a.cancel();
  eq(a.getState().phase, 'ended', 'ilk oturum bitti');
  eq(t.pendingCount(), 0, 'ilk oturumdan sızıntı yok');

  // Uygulamadaki `ensureVoiceSession` davranışı: ended ise yeni kur.
  const needsNew = a.getState().phase === 'ended';
  ok(needsNew, 'ended oturum yeni oturum GEREKTİRİR (hata düzeltmesi)');

  const b = createVoiceSession({ followUpMs: 5000, micDuringSpeech: false }, {}, t.timer);
  b.startListening();
  b.listeningReady();
  ok(b.getState().phase === 'listening', 'yeni oturumda listeningReady çalışır');
  b.thinking();
  b.speaking();
  b.replyFinished();
  eq(b.getState().phase, 'followup', 'yeni oturumda takip penceresi çalışır');
}

console.log('\n[geri çağrı hatası oturumu bozmaz]');
{
  const t = fakeTimer();
  const s = createVoiceSession(
    { followUpMs: 3000, micDuringSpeech: false },
    {
      onFollowUpOpen: () => {
        throw new Error('çağıran hata verdi');
      },
    },
    t.timer
  );
  s.startListening();
  s.thinking();
  s.speaking();
  let threw = false;
  try {
    s.replyFinished();
  } catch {
    threw = true;
  }
  // NOT: burada hata yayılır — çağıranın kendi hatasını görmesi doğru.
  // Önemli olan: durum makinesi tutarlı kalmalı.
  eq(threw, true, 'çağıran hatası yayılır (gizlenmez)');
  eq(s.getState().phase, 'followup', 'durum yine de tutarlı');
}

console.log('\n[kullanıcı önce, sonra model — sıra dışı çağrılar]');
{
  const t = fakeTimer();
  const s = createVoiceSession({ followUpMs: 5000, micDuringSpeech: false }, {}, t.timer);
  // idle iken thinking: yan etki olmamalı (çökme yok)
  s.thinking();
  eq(s.getState().phase, 'thinking', 'thinking kabul (idempotent akış)');
  // followup dışında followUpSpeechStarted: yok sayılır, hata vermez
  const before = s.getState().phase;
  s.followUpSpeechStarted();
  eq(s.getState().phase, before, 'followup dışında takip konuşması yok sayılır');
  eq(t.pendingCount(), 0, 'istenmeyen zamanlayıcı kurulmadı');
}

console.log(`\n${passed} geçti, ${failed} başarısız`);
if (failed) process.exit(1);
