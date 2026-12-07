/**
 * Yankı — iş durumu ve kontrollü yürütme testleri
 *
 * Test edilen güvenlik iddiaları:
 *  - source:'ai' veya 'routine' onay ATLATAMAZ
 *  - requestedApproval:'none' onay ATLATAMAZ
 *  - onaylı işin parametreleri değiştirilemez (TOCTOU)
 *  - aynı iş iki kez uygulanamaz (çift dokunuş)
 *  - açılışta yarım kalan işler uncertain'a düşer, gizlenmez, tekrar edilmez
 *  - grant verilirse onaysız çalışır; süresi dolunca tekrar onay ister
 *  - doğrulama başarısızsa iş failed olur
 *  - geçersiz geçişler reddedilir
 *
 * Çalıştır:  npx tsx scripts/jobs.test.ts
 */
import { createNodeDriver } from './support/node-sqlite-driver';
import { migrate } from '../lib/db/migrate';
import { createRecord, getRecord, updateRecord } from '../lib/records';
import {
  canTransition,
  createJob,
  getJob,
  transitionJob,
  reconcileInterruptedJobs,
  listJobs,
  isTerminal,
} from '../lib/jobs';
import { runAction, validateParams, getAction, getActions, cancelJob, ActionContext } from '../lib/actions';
import { createGrantStore } from '../lib/grants';
import type { SqlDriver } from '../lib/db/driver';

let passed = 0;
let failed = 0;
const failures: string[] = [];
function ok(cond: unknown, name: string, detail = '') {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    failures.push(name + (detail ? ` — ${detail}` : ''));
    console.log(`  ✗ ${name}${detail ? ' — ' + detail : ''}`);
  }
}
function eq(a: unknown, b: unknown, name: string) {
  ok(JSON.stringify(a) === JSON.stringify(b), name, `beklenen: ${JSON.stringify(b)} gelen: ${JSON.stringify(a)}`);
}

async function ctxFor(d: SqlDriver, source: any = 'manual'): Promise<ActionContext> {
  const store = createGrantStore(d);
  return {
    db: d,
    source,
    hasGrant: (id, now) => store.isGranted(id, now),
  };
}

async function main() {
  /* ------------------------------------------------- durum makinesi --- */
  console.log('\n[durum makinesi]');
  ok(canTransition('draft', 'running'), 'draft → running');
  ok(canTransition('awaiting_approval', 'running'), 'awaiting_approval → running');
  ok(canTransition('running', 'verifying'), 'running → verifying');
  ok(canTransition('verifying', 'done'), 'verifying → done');
  ok(canTransition('running', 'uncertain'), 'running → uncertain');
  ok(!canTransition('done', 'running'), 'done → running YASAK');
  ok(!canTransition('cancelled', 'running'), 'cancelled → running YASAK');
  ok(!canTransition('rolled_back', 'running'), 'rolled_back → running YASAK');
  ok(isTerminal('done') && isTerminal('cancelled') && isTerminal('rolled_back'), 'terminal durumlar');
  ok(!isTerminal('uncertain'), 'uncertain terminal DEĞİL (kullanıcı uzlaştırır)');

  console.log('\n[eşzamanlı iş sahiplenme — tek geçiş kazanmalı]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const job = await createJob(d, {
      kind: 'record.create', source: 'manual', approval: 'required',
      params: { type: 'note', title: 'race', body: '' }, now: 1000,
    });
    const starts = await Promise.all([
      transitionJob(d, job.id, 'running', { bumpAttempts: true }, 2000),
      transitionJob(d, job.id, 'running', { bumpAttempts: true }, 2000),
    ]);
    eq(starts.filter((result) => result.ok).length, 1, 'çift eşzamanlı start yalnız bir kez başarılı');
    eq((await getJob(d, job.id))?.state, 'running', 'kazanan yürütücü işi running yaptı');
    eq((await getJob(d, job.id))?.attempts, 1, 'attempts tek kez arttı');
    d.close();
  }

  /* -------------------------------------------- parametre doğrulama --- */
  console.log('\n[parametre doğrulama]');
  {
    const def = getAction('record.applyUpdate')!;
    ok(!validateParams(def, { recordId: 'r', expectedVersion: 'x' }).ok, 'yanlış tip reddedilir');
    ok(!validateParams(def, { recordId: 'r' }).ok, 'eksik zorunlu alan reddedilir');
    ok(!validateParams(def, { recordId: 'r', expectedVersion: 1, hacker: 'x' }).ok, 'bilinmeyen anahtar REDDEDİLİR');
    ok(validateParams(def, { recordId: 'r', expectedVersion: 1 }).ok, 'geçerli parametre kabul');
    const v = validateParams(def, { recordId: 'r', expectedVersion: 1, extra: 1 });
    ok(!v.ok && String((v as any).error).includes('bilinmeyen'), 'hata mesajı bilinmeyen anahtarı söyler');
    ok(!validateParams(getAction('record.get')!, { recordId: 'x'.repeat(200) }).ok, 'maxLength aşımı reddedilir');
  }

  /* ------------------------------------------------------ ONUR ATLATMA */
  console.log('\n[onay atlatma girişimleri — HEPSİ BAŞARISIZ OLMALI]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'A', body: 'eski', now: 1000 });

    // 1) source='ai' ile approval:'none' isteme
    const ctxAi = await ctxFor(d, 'ai');
    const r1 = await runAction(ctxAi, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'ai-yazdı' },
      source: 'ai',
      requestedApproval: 'none',
    });
    ok(!r1.ok, 'ai + approval:none → çalışmadı');
    ok(r1.needsApproval === true, 'ai + approval:none → onay istendi');
    const after1 = await getRecord(d, rec.id);
    eq(after1?.body, 'eski', 'AI onayı atlatamadı: veri DEĞİŞMEDİ');
    eq(after1?.version, 1, 'AI onayı atlatamadı: sürüm DEĞİŞMEDİ');

    // 2) source='routine' ile onaysız
    const ctxRoutine = await ctxFor(d, 'routine');
    const r2 = await runAction(ctxRoutine, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'rutin-yazdı' },
      source: 'routine',
    });
    ok(!r2.ok && r2.needsApproval, 'routine kaynağı onay atlatamaz');
    eq((await getRecord(d, rec.id))?.body, 'eski', 'routine: veri değişmedi');

    // 3) source='system' ile onaysız
    const ctxSys = await ctxFor(d, 'system');
    const r3 = await runAction(ctxSys, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'sistem' },
      source: 'system',
    });
    ok(!r3.ok && r3.needsApproval, 'system kaynağı da onay atlatamaz');

    // 4) Uydurma aksiyon
    const r4 = await runAction(ctxSys, { actionId: 'shell.exec', params: {}, source: 'ai' });
    ok(!r4.ok && String(r4.reason).includes('bilinmeyen'), 'bilinmeyen aksiyon reddedilir');

    d.close();
  }

  /* ------------------------------------------- onay → uygula akışı --- */
  console.log('\n[onay → uygula → doğrula]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'Akış', body: 'eski', now: 1000 });
    const ctx = await ctxFor(d, 'manual');

    const r1 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'yeni' },
      source: 'manual',
    });
    ok(r1.needsApproval === true, 'ilk deneme onay istedi');
    ok(r1.job?.state === 'awaiting_approval', 'iş awaiting_approval durumunda');
    ok(!!r1.preview?.summary.includes('yeni'), 'önizleme yeni değeri gösteriyor');
    eq((await getRecord(d, rec.id))?.body, 'eski', 'onay öncesi veri değişmedi');

    // onayla
    const r2 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'yeni' },
      source: 'manual',
      approvedJobId: r1.job!.id,
    });
    ok(r2.ok, 'onaylı iş uygulandı');
    ok(r2.verify?.ok === true, 'doğrulama geçti');
    eq(r2.job?.state, 'done', 'iş done');
    eq((await getRecord(d, rec.id))?.body, 'yeni', 'veri değişti');
    eq((await getRecord(d, rec.id))?.version, 2, 'sürüm 2');

    // 5) AYNI iş tekrar uygulanamaz (çift dokunuş)
    const r3 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'yeni' },
      source: 'manual',
      approvedJobId: r1.job!.id,
    });
    ok(!r3.ok, 'aynı onaylı iş ikinci kez çalışmaz');
    eq((await getRecord(d, rec.id))?.version, 2, 'çift dokunuş sürümü artırmadı');

    // 6) Onaylı işin parametreleri değiştirilemez (TOCTOU)
    const r4a = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 2, title: 'onaylanan' },
      source: 'manual',
    });
    ok(r4a.needsApproval, 'ikinci değişiklik onay bekliyor');
    const r4b = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 2, title: 'BAŞKA' },
      source: 'manual',
      approvedJobId: r4a.job!.id,
    });
    ok(!r4b.ok, 'onaylanan dışında parametreyle çalıştırma reddedilir');
    eq((await getRecord(d, rec.id))?.title, 'Akış', 'başlık değişmedi');

    // 7) Onay bekleyen iş iptal edilebilir
    const cancel = await cancelJob(d, r4a.job!.id);
    ok(cancel.ok, 'onay bekleyen iş iptal edildi');
    eq((await getJob(d, r4a.job!.id))?.state, 'cancelled', 'iş cancelled');

    d.close();
  }

  /* ------------------------------------- bayat sürüm → çakışma --- */
  console.log('\n[bayat sürüm onaydan sonra değişirse]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'Ç', body: 'v1', now: 1000 });
    const ctx = await ctxFor(d, 'manual');

    const r1 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'onaylanan' },
      source: 'manual',
    });
    ok(r1.needsApproval, 'onay bekliyor');

    // kullanıcı bu arada BAŞKA bir yerden değiştirdi
    await updateRecord(d, rec.id, { body: 'kullanıcı-değişikliği' }, 1, 'manual', 2000);

    const r2 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'onaylanan' },
      source: 'manual',
      approvedJobId: r1.job!.id,
    });
    ok(!r2.ok, 'bayat onay uygulanmaz');
    eq((await getRecord(d, rec.id))?.body, 'kullanıcı-değişikliği', 'kullanıcı değişikliği EZİLMEDİ');

    d.close();
  }

  /* ------------------------------------------------------ grant --- */
  console.log('\n[önceden verilmiş yetki (grant)]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'G', body: 'e', now: 1000 });
    const store = createGrantStore(d);
    const ctx: ActionContext = { db: d, source: 'ai', hasGrant: (id, now) => store.isGranted(id, now) };

    ok(!(await store.isGranted('record.applyUpdate')), 'başlangıçta grant yok');

    await store.grant('record.applyUpdate', 60_000, 1000);
    ok(await store.isGranted('record.applyUpdate', 2000), 'grant verildi');

    const r1 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'grantlı' },
      source: 'ai',
      now: 2000,
    });
    ok(r1.ok, 'grant varsa onay sorulmadan çalışır');

    // süre doldu
    ok(!(await store.isGranted('record.applyUpdate', 1000 + 61_000)), 'süre dolunca grant geçersiz');

    const r2 = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 2, body: 'grant-yok' },
      source: 'ai',
      now: 1000 + 61_000,
    });
    ok(r2.needsApproval === true, 'süre dolunca tekrar onay ister');

    await store.revokeAll();
    ok((await store.list()).length === 0, 'revokeAll temizler');

    d.close();
  }

  /* ----------------------------------- açılış uzlaştırma (uncertain) --- */
  console.log('\n[açılışta yarım kalan işler]');
  {
    const d = createNodeDriver();
    await migrate(d);

    // running'de kalmış iş (süreç öldü simülasyonu)
    const j1 = await createJob(d, { kind: 'record.applyUpdate', source: 'manual', approval: 'none', params: {}, now: 1000 });
    await transitionJob(d, j1.id, 'running', { bumpAttempts: true }, 1100);

    // verifying'de kalmış
    const j2 = await createJob(d, { kind: 'record.applyUpdate', source: 'manual', approval: 'none', params: {}, now: 1200 });
    await transitionJob(d, j2.id, 'running', {}, 1300);
    await transitionJob(d, j2.id, 'verifying', {}, 1400);

    // hiç başlamamış (draft)
    const j3 = await createJob(d, { kind: 'record.applyUpdate', source: 'ai', approval: 'none', params: {}, now: 1500 });

    // onay bekleyen (uygulama kapandı)
    const j4 = await createJob(d, { kind: 'record.applyUpdate', source: 'ai', approval: 'required', params: {}, now: 1600 });

    const { reconciled } = await reconcileInterruptedJobs(d, 5000);
    ok(reconciled.length === 4, '4 iş uzlaştırıldı');

    eq((await getJob(d, j1.id))?.state, 'uncertain', 'running → uncertain');
    eq((await getJob(d, j2.id))?.state, 'uncertain', 'verifying → uncertain');
    eq((await getJob(d, j3.id))?.state, 'cancelled', 'draft → cancelled (başlamamış)');
    eq((await getJob(d, j4.id))?.state, 'cancelled', 'awaiting_approval → cancelled');

    const uncertain = await getJob(d, j1.id);
    ok(!!uncertain?.error?.includes('doğrulanamadı'), 'uncertain iş GİZLENMİYOR, sebep yazılı');
    ok((await listJobs(d, { state: 'uncertain' })).length === 2, 'uncertain işler listede görünür');

    // ikinci uzlaştırma bir şey yapmamalı (idempotent)
    const again = await reconcileInterruptedJobs(d, 6000);
    ok(again.reconciled.length === 0, 'ikinci uzlaştırma idempotent');

    d.close();
  }

  /* ------------------------------------------- doğrulama başarısız --- */
  console.log('\n[doğrulama başarısız → failed]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'D', body: 'x', now: 1000 });
    const ctx = await ctxFor(d, 'manual');

    // execute'u başarılı görünen ama kaydı DEĞİŞTİRMEYEN sahte aksiyon
    const ACTIONS = getActions();
    ACTIONS['test.liar'] = {
      id: 'test.liar',
      version: 1,
      title: 'Yalancı',
      policy: 'none',
      sideEffect: 'write',
      params: { recordId: { type: 'string', required: true } },
      async execute() {
        return { ok: true, recordId: rec.id, newVersion: 99 };
      },
      async verify() {
        return { ok: false, detail: 'kayıt gerçekten değişmedi' };
      },
    };
    const r = await runAction(ctx, {
      actionId: 'test.liar',
      params: { recordId: rec.id },
      source: 'system',
    });
    ok(!r.ok, 'doğrulama başarısız → ok:false');
    eq(r.job?.state, 'failed', 'iş failed durumunda');
    ok(String(r.job?.error).includes('doğrulanamadı') || String(r.job?.error).includes('değişmedi'), 'hata sebebi kayıtlı');
    delete ACTIONS['test.liar'];

    d.close();
  }

  /* ---------------------------------------------- read aksiyonu --- */
  console.log('\n[okuma aksiyonu onay istemez]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'Oku', body: 'x', now: 1000 });
    const ctx = await ctxFor(d, 'ai');
    const r = await runAction(ctx, {
      actionId: 'record.get',
      params: { recordId: rec.id },
      source: 'ai',
    });
    ok(r.ok, 'record.get onaysız çalışır (sideEffect: none)');
    eq(r.job?.state, 'done', 'okuma işi done');
    d.close();
  }

  /* ---------------------------------------------------------------------- */
  /* record.create: onay → uygula → doğrula (uçtan uca)                     */
  /* ---------------------------------------------------------------------- */
  console.log('\n[record.create · onay → uygula → v1 doğrula]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const ctx = await ctxFor(d, 'manual');
    const params = { type: 'note', title: 'Alışveriş', body: 'süt, ekmek' };
    const count = async () => ((await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any).n as number;
    const before = await count();

    // 1) Onaysız yazma denemesi: kuyruğa girer, DB'de kayıt OLUŞMAZ.
    const queued = await runAction(ctx, {
      actionId: 'record.create',
      params,
      source: 'ai',
      requestedApproval: 'none',
    });
    ok(!queued.ok, 'record.create onaysız → ok:false (kuyruğa alındı)');
    eq(queued.reason, 'onay gerekiyor', 'gerekçe: onay gerekiyor');
    eq(await count(), before, 'onaysız denemede DB değişmedi (sıfır etki)');
    ok(!!queued.job, 'iş kaydı üretildi');
    eq(queued.job?.state, 'awaiting_approval', 'iş awaiting_approval');

    // 2) Onayla → uygula
    const applied = await runAction(ctx, {
      actionId: 'record.create',
      params,
      source: 'manual',
      approvedJobId: queued.job!.id,
    });
    ok(applied.ok, 'onaylı record.create uygulandı');
    eq(applied.job?.state, 'done', 'iş done durumuna geçti');
    ok(applied.verify?.ok === true, 'doğrulama geçti');
    ok(!!applied.outcome?.recordId, 'kayıt kimliği döndü');

    // 3) Doğrula: gerçekten yazıldı mı, sürüm izi var mı?
    const row = (await d.one('SELECT * FROM records WHERE id = ?', [applied.outcome!.recordId])) as any;
    ok(!!row, 'kayıt DB de var');
    eq(row.type, 'note', 'tür doğru');
    eq(row.title, 'Alışveriş', 'başlık doğru');
    eq(row.body, 'süt, ekmek', 'gövde doğru');
    eq(row.version, 1, 'sürüm 1');
    const vers = await d.all('SELECT * FROM record_versions WHERE recordId = ?', [applied.outcome!.recordId]);
    eq(vers.length, 1, 'tam olarak 1 sürüm izi');
    eq(await count(), before + 1, 'tam olarak 1 yeni kayıt');

    // 4) Aynı işi ikinci kez uygulama → reddedilmeli (çift dokunuş)
    const twice = await runAction(ctx, {
      actionId: 'record.create',
      params,
      source: 'manual',
      approvedJobId: queued.job!.id,
    });
    ok(!twice.ok, 'aynı iş iki kez uygulanamaz');
    eq(await count(), before + 1, 'ikinci deneme ek kayıt yaratmadı');

    d.close();
  }

  console.log('\n[aynı onaylı yazmanın eşzamanlı çift tetiklemesi]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const ctx = await ctxFor(d, 'manual');
    const params = { type: 'note', title: 'tek kayıt', body: 'aynı onay' };
    const queued = await runAction(ctx, {
      actionId: 'record.create', params, source: 'manual', requestedApproval: 'required', now: 10_000,
    });
    const execute = () => runAction(ctx, {
      actionId: 'record.create', params, source: 'manual', approvedJobId: queued.job!.id, now: 11_000,
    });
    const results = await Promise.all([execute(), execute()]);
    eq(results.filter((result) => result.ok).length, 1, 'aynı onaydan tek yürütme başarılı');
    eq((await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM records'))?.n, 1, 'çift tetikleme tek kayıt yazdı');
    eq((await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM record_versions'))?.n, 1, 'tek sürüm izi yazıldı');
    eq((await getJob(d, queued.job!.id))?.state, 'done', 'iş sonucu done olarak tutarlı kaldı');
    d.close();
  }

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed > 0) {
    console.log('\nBaşarısızlar:');
    failures.forEach((f) => console.log(' - ' + f));
    process.exit(1);
  }
}

main().catch((e) => {
  console.error('Test çöktü:', e);
  process.exit(1);
});
