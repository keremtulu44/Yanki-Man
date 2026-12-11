/**
 * Ses kombosu (yukarı→aşağı) makine testleri — pure JS, handset gerekmez.
 *
 * lib/volume-combo.ts, native YankiMediaService.onVolumeStep ile senkron
 * kuralları uygular; bu testler gesture semantiğini kilitler.
 */
import {
  COMBO_COOLDOWN_MS,
  COMBO_DEDUPE_MS,
  VolumeComboMachine,
} from '../lib/volume-combo';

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

/** Sonucu diziden oku — makineler tekil olduğundan sırayla çağır. */
function seq(m: VolumeComboMachine, steps: Array<[number, number, number]>): string[] {
  return steps.map(([o, n, t]) => m.step(o, n, t));
}

function main() {
  console.log('[ses kombosu — yukarı→aşağı gesture]');

  // 1) Temiz gest: yukarı, pencere içinde aşağı → tetik.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [4, 3, 1300],
    ]);
    check(r[0] === 'armed' && r[1] === 'trigger', 'yukarı + 300 ms içinde aşağı → tetik');
  }

  // 2) Pencere dışındaki aşağı tetiklemez; sonra yeni gest çalışır.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [4, 3, 1600], // 600 ms > 500 → kolu bırakır
      [3, 4, 2000],
      [4, 3, 2200],
    ]);
    check(
      r[0] === 'armed' && r[1] === 'reset' && r[2] === 'armed' && r[3] === 'trigger',
      'pencere dolunca aşağı yok sayılır, yeni gest tetikler',
    );
  }

  // 3) Sıkı sıra: kola ikinci yukarı gelirse kolu sıfırlar (rampa koruması).
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [4, 5, 1100],
      [5, 4, 1200],
    ]);
    check(
      r[0] === 'armed' && r[1] === 'reset' && r[2] === 'ignore',
      'yukarı-yukarı-aşağı → tetik YOK (tutma rampası güvende)',
    );
  }

  // 4) İlk adım aşağı olamaz; aşağıdan sonra gest bozulmaz.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [4, 3, 1000], // durgun-aşağı: kol kurulmaz
      [4, 3, 1050],
      [3, 4, 1100],
      [4, 3, 1300],
    ]);
    check(
      r[0] === 'ignore' && r[1] === 'ignore' && r[2] === 'armed' && r[3] === 'trigger',
      'aşağı ile başlanmaz, sonra yukarı-aşağı tetikler',
    );
  }

  // 5) Sınır basışı (new == old) yok sayılır — yön bilinemez.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [15, 15, 1000], // maks ses, yukarı bastı ama değer değişmedi
      [15, 14, 1050],
    ]);
    check(r[0] === 'ignore' && r[1] === 'ignore', 'değişmeyen değer yok sayılır (kombosu bozmaz/çalıştırır)');
  }

  // 6) OEM tekrarı: aynı çift 150 ms içinde → ikincisi yok sayılır,
  //    kolu bozmadan aşağı tetikler.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [3, 4, 1010], // dup yayın
      [4, 3, 1100],
    ]);
    check(
      r[0] === 'armed' && r[1] === 'ignore' && r[2] === 'trigger',
      'aynı çift tekrarı yok sayılır, kol korunur → tetik',
    );
  }

  // 7) Aynı çift, dedupe penceresi DIŞINDA → işlenir (kol sıfırlanır).
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [3, 4, 1000 + COMBO_DEDUPE_MS + 10], // gerçek ikinci basış sayılır
      [4, 3, 1250],
    ]);
    check(
      r[0] === 'armed' && r[1] === 'reset' && r[2] === 'ignore',
      'dedupe penceresi dışı tekrar işlenir (sıfırlar)',
    );
  }

  // 8) Soğuma: tetikten sonra 1 sn boyunca gest kabul edilmez.
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [4, 3, 1100], // tetik → soğuma 2100'e kadar
      [3, 4, 1500],
      [4, 3, 1600], // soğuma içinde
      [3, 4, 2200],
      [4, 3, 2300],
    ]);
    check(
      r[0] === 'armed' &&
        r[1] === 'trigger' &&
        r[2] === 'ignore' &&
        r[3] === 'ignore' &&
        r[4] === 'armed' &&
        r[5] === 'trigger',
      `tetikten sonra ${COMBO_COOLDOWN_MS} ms soğuma, sonra tekrar çalışır`,
    );
  }

  // 9) Pencere sınırı dahili (== windowMs tetikler).
  {
    const m = new VolumeComboMachine(500);
    const r = seq(m, [
      [3, 4, 1000],
      [4, 3, 1500], // tam 500 ms → hâlâ tetik
    ]);
    check(r[1] === 'trigger', 'tam pencere sınırı tetikler (>)');
  }

  // 10) reset(): yapılandırma yeniden yüklendiğinde kol düşer.
  {
    const m = new VolumeComboMachine(500);
    m.step(3, 4, 1000);
    m.reset();
    const r = m.step(4, 3, 1200);
    check(r === 'ignore', 'reset() sonrası kol yok → aşağı yok sayılır');
  }

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed > 0) process.exit(1);
}

main();
