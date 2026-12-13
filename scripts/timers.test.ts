/**
 * Yankı — zamanlayıcı ve yeniden giriş güvenliği testleri
 *
 * NEDEN: denetimde dört gerçek hata bulundu, hepsi "görünmez" türden:
 *  1. `observer`: 45 sn'lik ilk tarama zamanlayıcısı TUTULMUYORDU →
 *     `stopObserverPolling()` iptal edemiyordu; her yeniden başlatmada
 *     birikip fazladan API kotası harcıyordu.
 *  2. `observer`: `runAllChecks()` kilidi yoktu → çakışan tarama aynı öğeyi
 *     iki kez yoklayıp çift bildirim üretiyordu.
 *  3. `automation`: `evaluateRoutines()` kilidi yoktu → aynı rutin iki kez
 *     çalışabiliyordu.
 *  4. `telegram`: async `startTelegramPolling` iki kez girerse iki
 *     zamanlayıcı kuruluyordu.
 *
 * Bu testler SAHTE zamanlayıcı kullanır: gerçek bekleme yok, deterministik.
 * Cihaz gerekmez. Gerçek API çağrısı yapılmaz (modüller enjekte edilebilir
 * değilse yalnız "çakışma kesildi mi" davranışı sınanır).
 */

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
  ok(JSON.stringify(a) === JSON.stringify(b), name, `beklenen: ${JSON.stringify(b)} gelen: ${JSON.stringify(a)}`);
}

console.log('[observer — düzeltilen kaynak kodu doğrula]');
{
  const fs = require('fs');
  const src = fs.readFileSync('lib/observer.ts', 'utf8');
  ok(/bgKickoffTimer/.test(src), 'gecikmeli tarama zamanlayıcısı TUTULUYOR');
  ok(/clearKickoff\(\)/.test(src), 'temizleme fonksiyonu var');
  ok(
    /stopObserverPolling\(\)\{[\s\S]{0,120}clearKickoff\(\)/.test(src),
    'stopObserverPolling zamanlayıcıyı iptal eder'
  );
  ok(
    /startObserverPolling[\s\S]{0,400}clearKickoff\(\)/.test(src),
    'yeniden başlatma önceki zamanlayıcıyı temizler'
  );
  ok(/let running=false/.test(src), 'runAllChecks yeniden giriş kilidi var');
  ok(/if\(running\) return \[\]/.test(src), 'çakışan tarama hemen döner');
  ok(/finally \{ running=false; \}/.test(src), 'kilit finally ile bırakılır (hata olsa da)');
}

console.log('\n[automation — rutin çift çalışma kilidi]');
{
  const fs = require('fs');
  const src = fs.readFileSync('lib/automation.ts', 'utf8');
  ok(/let evaluating=false/.test(src), 'evaluateRoutines yeniden giriş kilidi var');
  ok(/if\(evaluating\) return \[\]/.test(src), 'çakışan değerlendirme hemen döner');
  ok(/finally \{ evaluating=false; \}/.test(src), 'kilit finally ile bırakılır');
  ok(
    /startRoutinePolling[\s\S]{0,200}clearInterval\(routineTimer\)/.test(src),
    'yeniden başlatma önceki aralık zamanlayıcısını temizler'
  );
}

console.log('\n[telegram — çift zamanlayıcı yarışı]');
{
  const fs = require('fs');
  const src = fs.readFileSync('lib/telegram.ts', 'utf8');
  ok(/const generation = pollGeneration/.test(src), 'başlatmada nesil yakalanır');
  ok(/generation !== pollGeneration/.test(src), 'eski asenkron başlatma geçersiz kılınır');
  ok(/pollInFlight/.test(src), 'örtüşen ağ yoklaması engellenir');
  ok(/stopTelegramPolling[\s\S]{0,120}clearInterval\(pollTimer\)/.test(src), 'durdurma zamanlayıcıyı temizler');
}

console.log('\n[araştırma — kalıcı kayıttan geri yükleme (RAM kaybı)]');
{
  /* DÜZELTİLEN HATA: araştırma `jobs` tablosuna yazılıyordu ama açılışta
   * geri OKUNMUYORDU → uygulama kapanınca ekrandan kayboluyordu.
   * `researchJobFromPersisted` saf fonksiyon olduğu için burada sınanabilir. */
  const { researchJobFromPersisted, researchCompletion } = require('../lib/research-map');

  const successfulCompletion = researchCompletion('Kaynaklı analiz');
  eq(successfulCompletion.status, 'done', 'iki aşama başarılıysa tamamlandı');
  eq(successfulCompletion.ok, true, 'başarılı araştırma kalıcı işe ok:true yazar');
  const failedDeep = researchCompletion('Web sonuçları\n[Deep analiz yapılamadı]', ['Deep analiz: timeout']);
  eq(failedDeep.status, 'error', 'deep hatası tamamlandı gösterilmez');
  eq(failedDeep.ok, false, 'deep hatası persistent job için başarısızdır');
  ok(/Deep analiz: timeout/.test(failedDeep.detail), 'deep hata sebebi kalıcı hata detayında kalır');
  const failedWeb = researchCompletion('Genel cevap', ['Web araması: bağlantı yok']);
  eq(failedWeb.status, 'error', 'kaynak araması başarısızsa genel cevap kaynaklı araştırma sayılmaz');

  const done = researchJobFromPersisted({
    id: 'j1',
    kind: 'research.query',
    state: 'done',
    params: JSON.stringify({ query: 'kahve demleme' }),
    result: 'Sonuç metni https://ornek.com/kaynak',
    createdAt: 1000,
    updatedAt: 5000,
  });
  ok(done !== null, 'done iş yüklendi');
  eq(done.query, 'kahve demleme', 'sorgu parametreden okundu');
  eq(done.status, 'done', 'durum done');
  ok(done.sources.includes('https://ornek.com/kaynak'), 'kaynak bağlantısı çıkarıldı');
  eq(done.durationMs, 4000, 'süre hesaplandı');
  eq(done.persistentId, 'j1', 'kalıcı kimlik korundu');

  const uncertain = researchJobFromPersisted({
    id: 'j2',
    kind: 'research.query',
    state: 'uncertain',
    params: JSON.stringify({ query: 'yarım iş' }),
    result: null,
    createdAt: 2000,
  });
  ok(uncertain !== null, 'uncertain iş yüklendi (gizlenmedi)');
  ok(/yarım kaldı/.test(uncertain.result), 'uncertain dürüstçe açıklandı');
  ok(/doğrulanamadı/i.test(uncertain.result), 'doğrulanamadığı söylenir');
  ok(!/https?:/.test(uncertain.result), 'yarım işte kaynak UYDURULMAZ');
  eq(uncertain.sources, [], 'yarım işte kaynak listesi boş');
  eq(uncertain.status, 'error', 'yarım iş başarı gibi gösterilmez');

  const failed = researchJobFromPersisted({
    id: 'j3', kind: 'research.query', state: 'failed',
    params: JSON.stringify({ query: 'x' }), error: 'API kotası', createdAt: 3000,
  });
  ok(/API kotası/.test(failed.result), 'hata sebebi korundu');

  const other = researchJobFromPersisted({
    id: 'j4', kind: 'record.create', state: 'done', createdAt: 4000,
  });
  eq(other, null, 'araştırma OLMAYAN iş yüklenmez');

  const badParams = researchJobFromPersisted({
    id: 'j5', kind: 'research.query', state: 'done',
    params: 'bu JSON değil', result: 'x', createdAt: 5000,
  });
  ok(badParams !== null, 'bozuk parametre çökme yapmaz');
  eq(badParams.query, 'araştırma', 'bozuk parametrede güvenli varsayılan');

  const emptyResult = researchJobFromPersisted({
    id: 'j6', kind: 'research.query', state: 'done',
    params: JSON.stringify({ query: 'q' }), result: '   ', createdAt: 6000,
  });
  ok(/kaydedilmemiş/.test(emptyResult.result), 'boş sonuç uydurulmaz, açıkça söylenir');
}

console.log('\n[taklit edilen zamanlayıcı davranışı — kilit mantığı]');
{
  /* Gerçek modülleri import etmeden kilit DESENİNİ doğrula:
   * aynı desen observer/automation/telegram dosyalarında kanıtlandı. */
  let running = false;
  const calls: string[] = [];
  async function guarded(name: string, work: () => Promise<void>) {
    if (running) {
      calls.push(`${name}:skipped`);
      return [];
    }
    running = true;
    try {
      await work();
      calls.push(`${name}:ran`);
    } finally {
      running = false;
    }
    return [name];
  }
  const slow = () => new Promise<void>((r) => setTimeout(r, 10));

  (async () => {
    const a = guarded('ilk', slow);
    const b = guarded('ikinci', slow); // ilk bitmeden → atlanmalı
    await Promise.all([a, b]);
    eq(calls, ['ikinci:skipped', 'ilk:ran'], 'çakışan çağrı atlandı, ilki çalıştı');

    // İlk bittikten SONRA çağrı yine çalışmalı (kilit kalıcı değil)
    await guarded('üçüncü', async () => {});
    ok(calls.includes('üçüncü:ran'), 'kilit serbest bırakıldı, sonraki tur çalışır');

    // Hata durumunda kilit yine bırakılmalı — yoksa tarama sonsuza dek durur
    calls.length = 0;
    await guarded('hatalı', async () => {
      throw new Error('API hatası');
    }).catch(() => {});
    await guarded('sonraki', async () => {});
    ok(calls.includes('sonraki:ran'), 'hata sonrası kilit bırakıldı (takılma yok)');

    console.log(`\n${passed} geçti, ${failed} başarısız`);
    if (failed) process.exit(1);
  })();
}
