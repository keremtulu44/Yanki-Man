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
  beginVoiceTurn,
  completeVoiceReply,
  createVoiceSession,
  clampFollowUp,
  FOLLOWUP_MIN_MS,
  FOLLOWUP_MAX_MS,
  FOLLOWUP_DEFAULT_MS,
  FOLLOWUP_START_TIMEOUT_MS,
  CONVERSATION_IDLE_DEFAULT_MS,
} from '../lib/voice-session';
import { createSpeechStartGate } from '../lib/speech-start-gate';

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
ok(FOLLOWUP_MAX_MS <= 15000, 'tek istek takip penceresi en fazla 15 sn');
eq(FOLLOWUP_DEFAULT_MS, 12000, 'tek istek takip varsayılanı 12 sn');
eq(CONVERSATION_IDLE_DEFAULT_MS, 60000, 'açık sohbet 60 sn sessizlikte kapanır');
eq(FOLLOWUP_START_TIMEOUT_MS, 8000, 'Bluetooth/tanıyıcı hazırlığı için kısa ama yeterli başlangıç üst sınırı');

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
  eq(t.pendingMs(), [FOLLOWUP_START_TIMEOUT_MS], 'önce yalnızca tanıyıcı başlangıcı için kısa bekçi kurulur');
  s.followUpListeningReady();
  eq(t.pendingMs(), [4000], 'tam kullanıcı penceresi tanıyıcı hazır olduktan sonra başlar');

  // Kullanıcı konuşmadı → pencere dolunca mikrofon kapanır ve oturum biter
  t.fire();
  eq(seen, ['open:4000', 'close', 'ended'], 'pencere doldu → close + ended');
  eq(s.getState().phase, 'ended', 'oturum bitti');
  eq(t.pendingCount(), 0, 'zamanlayıcı sızıntısı YOK');
}

console.log('\n[açık sohbet — yanıt sonrası dinlemeye döner, sessizlikte kapanır]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 12000, micDuringSpeech: false, conversationIdleMs: 60000 },
    {
      onFollowUpOpen: (ms) => seen.push(`open:${ms}`),
      onFollowUpClose: () => seen.push('close'),
      onFollowUpExpired: (kind) => seen.push(`expired:${kind}`),
      onEnded: () => seen.push('ended'),
    },
    t.timer,
  );
  s.startListening();
  s.thinking();
  eq(s.enableConversationMode(), true, 'açık sohbet seçeneği etkinleştirilir');
  eq(s.isConversationMode(), true, 'oturum sohbet modunu hatırlar');
  s.speaking();
  s.replyFinished();
  eq(s.getState().phase, 'followup', 'yanıt bitince sohbette mikrofon yeniden açılır');
  eq(seen, ['open:60000'], 'sohbet 60 saniyelik sessizlik süresini kullanır');
  s.followUpListeningReady();
  eq(t.pendingMs(), [60000], 'tanıyıcı hazır olunca sessizlik sayacı başlar');
  // Native recognizer restart içinde ikinci ready olayı süreyi uzatmamalı.
  s.followUpListeningReady();
  eq(t.pendingMs(), [60000], 'tanıyıcı yeniden açılışı süreyi sıfırlamaz');
  t.fire();
  eq(seen, ['open:60000', 'close', 'expired:conversation', 'ended'], 'sessizlikte kapanış ve tür bildirimi bir kez gelir');
  eq(s.getState().phase, 'ended', 'sessizlik süresi sonunda oturum kapanır');
  eq(t.pendingCount(), 0, 'sohbet kapanışında timer sızıntısı yok');
}

console.log('\n[recognizer başlatılamazsa mikrofon sonsuza kadar açık kalmaz]');
{
  const t = fakeTimer();
  const seen: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 5000, micDuringSpeech: false },
    {
      onFollowUpClose: () => seen.push('close'),
      onEnded: () => seen.push('ended'),
    },
    t.timer,
  );
  s.startListening();
  s.thinking();
  s.speaking();
  s.replyFinished();
  eq(t.pendingMs(), [FOLLOWUP_START_TIMEOUT_MS], 'tanıyıcı açılış bekçisi kurulur');
  t.fire();
  eq(seen, ['close', 'ended'], 'tanıyıcı hazır olmazsa fail-closed');
  eq(t.pendingCount(), 0, 'başlatma timeoutunda timer sızıntısı yok');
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
  eq(t.pendingCount(), 1, 'tanıyıcı başlangıç bekçisi açık');

  s.followUpListeningReady();
  eq(t.pendingMs(), [6000], 'gerçek dinleme penceresi native start olayında başlar');
  s.followUpSpeechStarted();
  eq(s.getState().phase, 'listening', 'gerçek kullanıcı konuşması → listening');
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

console.log('\n[uzun oturum — 20+ tur ve takip durumu]');
{
  const t = fakeTimer();
  const ready: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 5000, micDuringSpeech: false },
    { onListeningReady: (kind) => ready.push(kind) },
    t.timer
  );

  for (let turn = 1; turn <= 20; turn++) {
    if (turn === 1) {
      s.startListening();
      s.listeningReady();
    } else {
      s.followUpListeningReady();
      s.followUpSpeechStarted();
    }
    s.thinking();
    s.speaking();
    s.replyFinished();
    eq(s.getState().turns, turn, `${turn}. tur doğru sayıldı`);
    eq(s.getState().phase, 'followup', `${turn}. tur sonrası takip açık`);
    eq(t.pendingCount(), 1, `${turn}. turda tek takip zamanlayıcısı`);
  }

  s.followUpListeningReady();
  s.followUpSpeechStarted();
  s.thinking();
  s.speaking();
  s.replyFinished();
  eq(s.getState().turns, 21, '20 turdan sonra sonraki tur da çalışır');
  eq(s.getState().phase, 'followup', '21. turdan sonra takip durumu geçerli');
  s.cancel();
  eq(t.pendingCount(), 0, 'uzun oturum iptalinde zamanlayıcı sızıntısı yok');
  eq(ready[0], 'first', 'ilk tur ilk olarak bildirildi');
}

console.log('\n[mikrofon açılış callback hatası — oturum fail closed]');
{
  const t = fakeTimer();
  const events: string[] = [];
  const s = createVoiceSession(
    { followUpMs: 3000, micDuringSpeech: false },
    {
      onFollowUpOpen: () => {
        throw new Error('çağıran hata verdi');
      },
      onFollowUpClose: () => events.push('close'),
      onEnded: () => events.push('ended'),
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
  eq(threw, true, 'çağıran hatası yayılır (gizlenmez)');
  eq(s.getState().phase, 'ended', 'mikrofon açılış hatası oturumu kapatır');
  eq(events, ['close', 'ended'], 'hata halinde mikrofona kapat komutu gider');
  eq(t.pendingCount(), 0, 'callback hatası takip timerı bırakmaz');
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

async function testVoiceTurnLifecycle() {
  console.log('\n[kulaklıkla söz kesme — geç gelen TTS sonucu dinlemeyi kapatmaz]');
  {
    const t = fakeTimer();
    const events: string[] = [];
    const s = createVoiceSession({ followUpMs: 12000, micDuringSpeech: false }, { onFollowUpClose: () => events.push('close') }, t.timer);
    s.startListening();
    s.thinking();
    let finishSpeech!: (success: boolean) => void;
    const pending = completeVoiceReply(s, () => new Promise<boolean>((resolve) => { finishSpeech = resolve; }));
    eq(s.getState().phase, 'speaking', 'yanıt TTS aşamasında');
    eq(s.interruptSpeaking(), true, 'donanım tetiklemesi speaking durumunu böler');
    eq(s.getState().phase, 'listening', 'kesme sonrası tanıma açık kalır');
    finishSpeech(false);
    eq(await pending, false, 'eski TTS başarıyla tamamlanmış sayılmaz');
    eq(s.getState().phase, 'listening', 'geç TTS callback yeni dinleme turunu kapatmaz');
    eq(events, [], 'kesme takip penceresi kapatması değildir');
    s.cancel();
  }

  console.log('\n[izin/başlatma beklerken iptal — geç gelen recognizer start engellenir]');
  {
    const gate = createSpeechStartGate();
    const pendingPermission = gate.begin();
    ok(gate.isCurrent(pendingPermission), 'başlatma talebi güncel');
    gate.invalidate();
    ok(!gate.isCurrent(pendingPermission), 'kullanıcı iptali bekleyen izin/start talebini geçersiz kılar');
    const nextTurn = gate.begin();
    ok(gate.isCurrent(nextTurn), 'sonraki sesli tur yeni generation alır');
    ok(!gate.isCurrent(pendingPermission), 'eski izin yanıtı yeni turu başlatamaz');
  }

  console.log('\n[final STT → send → TTS → sınırlı takip — uygulama lifecycle helper\'ları]');
  {
    const t = fakeTimer();
    const events: string[] = [];
    const s = createVoiceSession(
      { followUpMs: 3200, micDuringSpeech: false },
      {
        onFollowUpOpen: (ms) => events.push(`mic-open:${ms}`),
        onFollowUpClose: () => events.push('mic-close'),
        onEnded: () => events.push('ended'),
      },
      t.timer
    );

    s.startListening();
    s.listeningReady('first');
    ok(beginVoiceTurn(s), 'final recognition send() içinde thinking durumuna alınır');
    eq(s.getState().phase, 'thinking', 'tanıma → send geçişi thinking');

    let speechCalls = 0;
    const completed = await completeVoiceReply(s, async () => {
      speechCalls++;
      return true;
    });
    eq(speechCalls, 1, 'send yanıtı TTS ile gerçekten okunur');
    eq(completed, true, 'başarılı TTS tamamlandı');
    eq(s.getState().phase, 'followup', 'yanıt tamamlanınca takip penceresi açılır');
    eq(events, ['mic-open:3200'], 'takip yalnız başarılı TTS sonrası mikrofonu açar');
    eq(t.pendingMs(), [FOLLOWUP_START_TIMEOUT_MS], 'tanıyıcı hazır olmadan tam dinleme süresi başlamaz');
    s.followUpListeningReady();
    eq(t.pendingMs(), [3200], 'mikrofon süresi ayarlı ve sınırlı');
    s.followUpSpeechStarted();
    ok(beginVoiceTurn(s), 'takipteki sonraki STT sonucu da yeni send turu olur');
    await completeVoiceReply(s, async () => true);
    eq(s.getState().turns, 2, 'ikinci sesli yanıt takip sayacını ilerletir');
    eq(t.pendingCount(), 1, 'uzayan sesli görüşmede tek aktif takip zamanlayıcısı');
    s.cancel();
    eq(s.getState().phase, 'ended', 'kullanıcı iptali takip oturumunu bitirir');
    eq(t.pendingCount(), 0, 'iptal takip zamanlayıcısını temizler');
  }

  console.log('\n[takip açılırken senkron iptal — timer kurulmaz]');
  {
    const t = fakeTimer();
    let session!: ReturnType<typeof createVoiceSession>;
    const events: string[] = [];
    session = createVoiceSession(
      { followUpMs: 5000, micDuringSpeech: false },
      {
        onFollowUpOpen: () => session.cancel(),
        onFollowUpClose: () => events.push('close'),
        onEnded: () => events.push('ended'),
      },
      t.timer
    );
    session.startListening();
    session.thinking();
    session.speaking();
    session.replyFinished();
    eq(session.getState().phase, 'ended', 'callback içi iptal phase ended yapar');
    eq(events, ['close', 'ended'], 'iptal callbackleri bir kez çalışır');
    eq(t.pendingCount(), 0, 'iptalden sonra pencere timerı kurulmaz');
  }

  console.log('\n[TTS hatası / kapalı TTS — fail closed]');
  {
    const t = fakeTimer();
    const events: string[] = [];
    const s = createVoiceSession(
      { followUpMs: 5000, micDuringSpeech: false },
      {
        onFollowUpOpen: () => events.push('mic-open'),
        onFollowUpClose: () => events.push('mic-close'),
        onEnded: () => events.push('ended'),
      },
      t.timer
    );
    s.startListening();
    ok(beginVoiceTurn(s), 'STT sonucu işlenmek üzere claim edilir');
    const completed = await completeVoiceReply(s, async () => false);
    eq(completed, false, 'TTS hata sonucu başarısız sayılır');
    eq(s.getState().phase, 'ended', 'TTS başarısızsa ses oturumu kapanır');
    eq(events, ['mic-close', 'ended'], 'hata sonrası mikrofon açılmaz');
    eq(t.pendingCount(), 0, 'hata sonrası takip zamanlayıcısı yok');
  }

  console.log('\n[TTS sırasında kullanıcı iptali / geç gelen completion]');
  {
    const t = fakeTimer();
    const events: string[] = [];
    const s = createVoiceSession(
      { followUpMs: 5000, micDuringSpeech: false },
      {
        onFollowUpOpen: () => events.push('mic-open'),
        onEnded: () => events.push('ended'),
      },
      t.timer
    );
    s.startListening();
    ok(beginVoiceTurn(s), 'sesli istek başlatıldı');
    let finishSpeech!: (success: boolean) => void;
    const pending = completeVoiceReply(
      s,
      () => new Promise<boolean>((resolve) => {
        finishSpeech = resolve;
      })
    );
    eq(s.getState().phase, 'speaking', 'TTS beklerken session speaking');
    s.cancel();
    finishSpeech(true);
    eq(await pending, false, 'iptal sonrası geç completion reddedilir');
    eq(s.getState().phase, 'ended', 'geç TTS sonucu sessionı yeniden açmaz');
    eq(events, ['ended'], 'iptalden sonra mikrofon takip için açılmaz');
    eq(t.pendingCount(), 0, 'iptal penceresi zamanlayıcı bırakmaz');
  }

  console.log('\n[yazılı tur / bitmiş session — mikrofona sahiplenme yok]');
  {
    const t = fakeTimer();
    const s = createVoiceSession({ followUpMs: 5000, micDuringSpeech: false }, {}, t.timer);
    ok(!beginVoiceTurn(s), 'idle oturum text-only send tarafından voice turn olarak işaretlenemez');
    eq(s.getState().phase, 'idle', 'yazılı mesaj için voice phase değişmez');

    s.startListening();
    s.cancel();
    ok(!beginVoiceTurn(s), 'kullanıcı iptal edince geç gelen STT sonucu sahiplenilmez');
    let spokenAfterCancel = false;
    eq(
      await completeVoiceReply(s, async () => {
        spokenAfterCancel = true;
        return true;
      }),
      false,
      'iptal edilmiş session reply tamamlayamaz'
    );
    eq(spokenAfterCancel, false, 'iptal sonrası TTS callback çağrılmaz');
    eq(t.pendingCount(), 0, 'text-only/iptal yolunda takip zamanlayıcısı yok');
  }
}

testVoiceTurnLifecycle()
  .then(() => {
    console.log(`\n${passed} geçti, ${failed} başarısız`);
    if (failed) process.exit(1);
  })
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
