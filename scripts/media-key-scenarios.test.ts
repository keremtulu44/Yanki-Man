/**
 * Medya tuşu SENARYO testleri — `lib/media-key-machine.ts` (native
 * handleKey portu) üzerinde cihazsız koşturulur.
 *
 * Kapsanan senaryolar (kalibrasyon öncesi davranış sözleşmesi):
 *  1  normal üçlü basış (150 ms aralık) → eşleşme
 *  2  yavaş üçlü (pencere aşımı) → eşleşme yok, basışlar çalara gecikmeli iletilir
 *  3  yabancı tuş (NEXT) sayımı keser
 *  4  orta tuş ailesi karışımı (126/127/85/79) → eşleşme
 *  5  trigger NEXT(87) iken PLAY sayılmaz
 *  6  yakalama modu: pass + sayaç (capture 1/3 → match 3/3)
 *  7  yakalama modunda yabancı tuş sayımı sıfırlar
 *  8  disabled: her şey akışa
 *  9  yankı (pendingResend) sayıma girmez
 * 10  hold jesti: eşik dolunca tetik, kısa basış akışa
 * 11  tekrar (repeat) çift sayım yapmaz
 * 12  tek basış (taps=1) anında tetikler
 * 13  müzik çalarken: yol B (dinleyici) eşleşir; yol A'da session flush
 *     yabancı çalara iletir (müzik durunca chirp geri alır — cihaz işi)
 * 14  pencere içinde UP'lar tamamlanmazsa flush son olay DOWN ise
 *     UP_PASS beklenir (native upAfter aynası)
 */
import { MIDDLE_KEYS, MediaKeyMachine, MachineKey, MachineConfig } from '../lib/media-key-machine';

let passed = 0;
let failed = 0;
function check(condition: unknown, label: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.log(`  ✗ ${label}`);
  }
}

const BASE: MachineConfig = {
  enabled: true,
  capture: false,
  triggerCode: 85,
  taps: 3,
  windowMs: 700,
  holdMs: 0,
  sessionActive: false,
  listenerPath: true,
};

/** Tek basış: DOWN + UP (eventTime verilen an, basılı süre 40 ms). */
function press(code: number, t: number, holdMs = 40): MachineKey[] {
  return [
    { code, action: 'down', eventTime: t },
    { code, action: 'up', eventTime: t + holdMs, downTime: t },
  ];
}

function run(cfg: Partial<MachineConfig>, keys: MachineKey[], at?: number): MediaKeyMachine {
  const m = new MediaKeyMachine({ ...BASE, ...cfg });
  for (const k of keys) m.handleKey(k);
  if (at !== undefined) m.advanceTo(at);
  return m;
}

function main() {
  console.log('[senaryo 1 — normal üçlü basış, 150 ms aralık]');
  {
    const m = new MediaKeyMachine(BASE);
    const seq = [...press(126, 1000), ...press(126, 1150), ...press(126, 1300)];
    const outs = seq.map((k) => m.handleKey(k));
    check(m.fires.length === 1 && m.fires[0].code === 126, 'üçlü eşleşti (PLAY ailesi)');
    check(outs[4].fired === true && outs[4].state === 'match', '3. DOWN match durumuyla tükendi');
    check(outs[5].consumed === true && outs[5].state === 'match', 'tamamlayan UP match olarak tüketildi');
    check(m.passed.length === 0 && m.forwarded.length === 0, 'hiçbir basış çalara gitmedi');
    check(m.pendingTimers === 0, 'pencere zamanlayıcısı iptal edildi');
  }

  console.log('[senaryo 2 — yavaş üçlü: pencere aşımı, basışlar gecikmeli iletilir]');
  {
    const m = new MediaKeyMachine(BASE);
    m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    m.advanceTo(1000 + 701); // pencere doldu → flush
    check(m.fires.length === 0, 'eşleşme yok');
    check(m.pendingEchoCount === 2, 'ilk basış yankı kuyruğunda (session yok → yeniden gönderim)');
    const echos = m.deliverEchoes();
    check(echos.length === 2 && echos.every((e) => e.consumed === false), 'yankılar akışa bırakıldı (sayıma girmedi)');
    // ikinci/üçüncü basış yeni pencerede başlar ama tek başına eşleşmez
    m.handleKey({ code: 126, action: 'down', eventTime: 2000 });
    m.handleKey({ code: 126, action: 'up', eventTime: 2040, downTime: 2000 });
    m.handleKey({ code: 126, action: 'down', eventTime: 2150 });
    m.handleKey({ code: 126, action: 'up', eventTime: 2190, downTime: 2150 });
    check(m.fires.length === 0, 'yeni pencere de tek/çift basışla eşleşmedi');
    check(m.passed.length === 0, 'yeni basışlar hâlâ sayılıyor (tükendi)');
  }

  console.log('[senaryo 3 — yabancı tuş (NEXT) sayımı keser]');
  {
    const m = new MediaKeyMachine(BASE);
    m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    const nextDown = m.handleKey({ code: 87, action: 'down', eventTime: 1100 });
    check(nextDown.state === 'pass' && nextDown.consumed === false, 'NEXT akışa bırakıldı (müzik atlar)');
    m.handleKey({ code: 87, action: 'up', eventTime: 1140, downTime: 1100 });
    m.handleKey({ code: 126, action: 'down', eventTime: 1200 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1240, downTime: 1200 });
    m.handleKey({ code: 126, action: 'down', eventTime: 1350 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1390, downTime: 1350 });
    check(m.fires.length === 0, 'NEXT sayımı kesti → üçüncü basış yeni sayımdan geldi, eşleşme yok');
    check(m.pendingEchoCount === 2, 'kesilen sayımın basışları yankı kuyruğuna gitti');
  }

  console.log('[senaryo 4 — orta tuş ailesi karışımı (126 → 127 → 85)]');
  {
    const m = new MediaKeyMachine(BASE); // trigger 85
    const seq = [...press(126, 1000), ...press(127, 1150), ...press(85, 1300)];
    for (const k of seq) m.handleKey(k);
    check(m.fires.length === 1, 'karışık aile üçlüsü eşleşti');
  }

  console.log('[senaryo 5 — trigger NEXT(87): PLAY ailesi sayılmaz]');
  {
    const m = new MediaKeyMachine({ ...BASE, triggerCode: 87 });
    const seq = [...press(126, 1000), ...press(126, 1150), ...press(126, 1300)];
    const outs = seq.map((k) => m.handleKey(k));
    check(m.fires.length === 0, 'PLAY basışları NEXT tetiğine uymadı');
    check(outs.every((o) => o.state === 'pass'), 'hepsi pass durumuyla akışta');
    const seq2 = [...press(87, 2000), ...press(87, 2150), ...press(87, 2300)];
    for (const k of seq2) m.handleKey(k);
    check(m.fires.length === 1, 'NEXT üçlüsü eşleşti');
  }

  console.log('[senaryo 6 — yakalama modu: pass + sayaç]');
  {
    const m = new MediaKeyMachine({ ...BASE, capture: true });
    const seq = [...press(126, 1000), ...press(126, 1150), ...press(126, 1300)];
    const outs = seq.map((k) => m.handleKey(k));
    check(outs.every((o) => o.consumed === false), 'yakalamada hiçbir olay tüketilmedi (akışta)');
    check(outs[0].state === 'capture 1/3' && outs[2].state === 'capture 2/3', 'DOWN sayacı 1/3 → 2/3');
    check(outs[4].state === 'capture 3/3' || outs[4].state === 'capture match 3/3', `3. DOWN sayaçta (gelen: ${outs[4].state})`);
    check(m.fires.length === 0, 'yakalamada tetik YOK (yalnız kayıt)');
    // tamamlama: 3. DOWN 'capture match 3/3' döndürmeli
    check(outs[4].state === 'capture match 3/3', `match satırı: ${outs[4].state}`);
  }

  console.log('[senaryo 7 — yakalamada yabancı tuş sayımı sıfırlar]');
  {
    const m = new MediaKeyMachine({ ...BASE, capture: true });
    m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    const next = m.handleKey({ code: 87, action: 'down', eventTime: 1100 });
    check(next.state === 'capture', `NEXT yakalamada 'capture' (sayım kesildi) — gelen: ${next.state}`);
    m.handleKey({ code: 87, action: 'up', eventTime: 1140, downTime: 1100 });
    const again = m.handleKey({ code: 126, action: 'down', eventTime: 1200 });
    check(again.state === 'capture 1/3', `sıfır sonrası 1/3 — gelen: ${again.state}`);
  }

  console.log('[senaryo 8 — disabled: her şey akışa, sayaç yok]');
  {
    const m = new MediaKeyMachine({ ...BASE, enabled: false });
    const outs = [...press(126, 1000), ...press(126, 1150), ...press(126, 1300)].map((k) => m.handleKey(k));
    check(m.fires.length === 0 && outs.every((o) => o.state === 'disabled'), 'disabled durumu, tetik yok');
    check(outs.every((o) => o.consumed === false), 'hepsi akışta');
  }

  console.log('[senaryo 9 — yankı (pendingResend) sayıma girmez]');
  {
    const m = new MediaKeyMachine(BASE);
    m.handleKey({ code: 126, action: 'down', eventTime: 500 });
    m.handleKey({ code: 126, action: 'up', eventTime: 540, downTime: 500 });
    m.advanceTo(500 + 701); // flush (session yok) → pendingResend + yankı kuyruğu
    check(m.pendingEchoCount === 2, 'flush yankıları bekliyor');
    check(m.echoes.length === 2, 'iki olay yeniden gönderildi');
    const outcomes = m.deliverEchoes();
    check(outcomes.length === 2 && outcomes.every((o) => o.consumed === false), 'yankılar akışa bırakıldı');
    // aynı anahtar tekrar gelirse (session kopyası gecikirse) hâlâ akışta kalır
    const replay = m.handleKey({ code: 126, action: 'down', eventTime: 500 });
    check(replay.consumed === false && m.fires.length === 0, 'yankı DOWN sayıma girmedi');
    // yeni taze basışlar sayımaya devam eder
    const fresh = m.handleKey({ code: 126, action: 'down', eventTime: 2000 });
    check(fresh.state === 'count 1/3', `taze basış sayıldı — gelen: ${fresh.state}`);
  }

  console.log('[senaryo 10 — hold jesti: 650 ms eşik]');
  {
    const m = new MediaKeyMachine({ ...BASE, holdMs: 650 });
    const down = m.handleKey({ code: 85, action: 'down', eventTime: 1000 });
    check(down.consumed && down.state === 'hold', 'DOWN beklemeye alındı (hold)');
    m.advanceTo(1000 + 649);
    check(m.fires.length === 0, 'eşik dolmadan tetiklenmedi');
    m.advanceTo(1000 + 650);
    check(m.fires.length === 1, 'eşik dolunca tetiklendi (UP gerekmeden)');
    const up = m.handleKey({ code: 85, action: 'up', eventTime: 2000, downTime: 1000 });
    check(up.consumed && up.state === 'match', 'tamamlayan UP tüketildi');
    // kısa basış
    const m2 = new MediaKeyMachine({ ...BASE, holdMs: 650 });
    m2.handleKey({ code: 85, action: 'down', eventTime: 1000 });
    const shortUp = m2.handleKey({ code: 85, action: 'up', eventTime: 1300, downTime: 1000 });
    check(shortUp.state === 'forward' && m2.fires.length === 0, 'kısa basış akışa bırakıldı (müzik tuşu kaybolmaz)');
    check(m2.forwarded.length === 0 && m2.pendingEchoCount === 2, 'session yoksa yankıyla iletilir');
  }

  console.log('[senaryo 11 — repeat çift sayım yapmaz]');
  {
    const m = new MediaKeyMachine(BASE);
    m.handleKey({ code: 126, action: 'down', eventTime: 1000 }); // gerçek 1
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    m.handleKey({ code: 126, action: 'down', eventTime: 1150, repeat: 1 }); // basılı tutma tekrarı
    m.handleKey({ code: 126, action: 'down', eventTime: 1200, repeat: 2 });
    const second = m.handleKey({ code: 126, action: 'down', eventTime: 1300 }); // gerçek 2
    check(second.fired === false && second.state === 'count 2/3', `repeat'ler sayıma girmedi (2/3) — gelen: ${second.state}`);
    const third = m.handleKey({ code: 126, action: 'down', eventTime: 1450 }); // gerçek 3
    check(third.fired === true, '3. gerçek basış eşleşti');
  }

  console.log('[senaryo 12 — taps=1: tek basış anında tetik]');
  {
    const m = new MediaKeyMachine({ ...BASE, taps: 1 });
    const out = m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    check(out.fired && out.state === 'match', 'ilk DOWN tetikledi');
    const up = m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    check(up.state === 'match' && up.consumed, 'UP match olarak tüketildi');
  }

  console.log('[senaryo 13 — müzik çalarken: yol B eşleşir, yol A flush çalara iletir]');
  {
    // Yol B (dinleyici): müzik çalarken sistem bize ÖNCE sorar → eşleşme çalışır
    const pathB = new MediaKeyMachine({ ...BASE, listenerPath: true, sessionActive: false });
    for (const k of [...press(126, 1000), ...press(126, 1150), ...press(126, 1300)]) pathB.handleKey(k);
    check(pathB.fires.length === 1, 'yol B: müzik çalarken üçlü basış eşleşti (dinleyici önce sorulur)');
    // Yol A (session): pencere aşımında basışlar yabancı çalara gider
    const pathA = new MediaKeyMachine({ ...BASE, listenerPath: false, sessionActive: true });
    pathA.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    pathA.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    pathA.advanceTo(1000 + 701);
    check(pathA.forwarded.length === 2 && pathA.fires.length === 0, 'yol A: pencere aşımı → basışlar çalara iletildi (gecikmeli)');
    check(pathA.pendingEchoCount === 0, 'yol A’da yankı kuyruğu yok (doğrudan iletim)');
  }

  console.log('[senaryo 14 — flush son olay DOWN ise UP_PASS beklenir]');
  {
    const m = new MediaKeyMachine(BASE);
    m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    m.handleKey({ code: 126, action: 'down', eventTime: 1150 });
    m.advanceTo(1150 + 701); // flush: son olay DOWN → upAfter=UP_PASS
    const lateUp = m.handleKey({ code: 126, action: 'up', eventTime: 1900, downTime: 1150 });
    check(lateUp.state === 'forward' && lateUp.consumed === false, 'geç UP Forward durumuyla akışa bırakıldı');
    check(m.fires.length === 0, 'eşleşme yok');
  }

  console.log('[senaryo 15 — yakalama hold: süre okuması]');
  {
    const m = new MediaKeyMachine({ ...BASE, capture: true, holdMs: 650 });
    const d = m.handleKey({ code: 85, action: 'down', eventTime: 1000 });
    check(d.state === 'capture hold', `hold bekliyor — gelen: ${d.state}`);
    const u1 = m.handleKey({ code: 85, action: 'up', eventTime: 1300, downTime: 1000 });
    check(u1.state === 'capture hold 300ms', `kısa süre — gelen: ${u1.state}`);
    m.handleKey({ code: 85, action: 'down', eventTime: 2000 });
    const u2 = m.handleKey({ code: 85, action: 'up', eventTime: 2800, downTime: 2000 });
    check(u2.state === 'capture hold 800ms match', `eşik üstü süre → match — gelen: ${u2.state}`);
    check(m.fires.length === 0, 'yakalamada hold da tetiklemez');
  }

  console.log('[senaryo 16 — yakalama: pencere dışı basış aralığı görünür]');
  {
    const m = new MediaKeyMachine({ ...BASE, capture: true });
    const a = m.handleKey({ code: 126, action: 'down', eventTime: 1000 });
    check(a.state === 'capture 1/3', `ilk basış düz — gelen: ${a.state}`);
    m.handleKey({ code: 126, action: 'up', eventTime: 1040, downTime: 1000 });
    const b = m.handleKey({ code: 126, action: 'down', eventTime: 4000 }); // 3 sn sonra
    check(
      b.state === 'capture 1/3 (önceki +3000ms)',
      `pencere dışı aralık görünür — gelen: ${b.state}`,
    );
    const c = m.handleKey({ code: 126, action: 'down', eventTime: 4200 }); // pencere içi
    check(c.state === 'capture 2/3', `pencere içi düz sayaç — gelen: ${c.state}`);
    const d = m.handleKey({ code: 126, action: 'down', eventTime: 4400 });
    check(d.state === 'capture match 3/3', `üçüncü basış match — gelen: ${d.state}`);
    const e = m.handleKey({ code: 126, action: 'down', eventTime: 9000 });
    check(
      e.state === 'capture 1/3 (önceki +4600ms)',
      `match sonrası aralık korunur — gelen: ${e.state}`,
    );
  }

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed > 0) process.exit(1);
}

main();
