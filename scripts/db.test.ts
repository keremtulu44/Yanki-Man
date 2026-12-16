/**
 * Yankı — veritabanı entegrasyon testleri
 *
 * GERÇEK SQLite üzerinde çalışır (node:sqlite). Test edilenler:
 *  - migrasyon 0→SCHEMA_VERSION, idempotentlik, user_version
 *  - kayıt oluştur/oku/listele/ara
 *  - koşullu güncelleme ve ÇAKIŞMA (bayat sürüm ezmez)
 *  - snapshot + geri alma (yeni sürüm olarak)
 *  - geri almanın geri alınması (redo)
 *  - transaction rollback (hata → hiçbir iz kalmaz)
 *  - yumuşak silme
 *
 * Çalıştır:  npx tsx scripts/db.test.ts
 */
import { createNodeDriver } from './support/node-sqlite-driver';
import { ensureSchema, migrate, readSchemaVersion, schemaCompatible } from '../lib/db/migrate';
import { SCHEMA_VERSION, pendingMigrations, MIGRATIONS } from '../lib/db/schema';
import {
  createRecord,
  getRecord,
  listRecords,
  searchRecords,
  updateRecord,
  restoreVersion,
  listVersions,
  softDeleteRecord,
  diffRecord,
  describeChanges,
  isRecordType,
} from '../lib/records';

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

async function main() {
  /* -------------------------------------------------------- migrasyon --- */
  console.log('\n[migrasyon]');
  {
    const d = createNodeDriver();
    eq(await readSchemaVersion(d), 0, 'yeni DB user_version = 0');

    const r1 = await migrate(d);
    eq(r1.from, 0, 'migrasyon başlangıç sürümü 0');
    eq(r1.to, SCHEMA_VERSION, `migrasyon sonrası v${SCHEMA_VERSION}`);
    eq(r1.applied, MIGRATIONS.map((m) => m.version), 'tüm migrasyonlar sırayla uygulandı');

    const r2 = await migrate(d);
    eq(r2.applied, [], 'ikinci migrasyon idempotent (0 uygulama)');
    eq(r2.to, SCHEMA_VERSION, 'ikinci sonrası sürüm aynı');

    // Tablolar gerçekten var mı — gerçek sorgu
    const tables = await d.all<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
    );
    const names = tables.map((t) => t.name);
    for (const t of ['records', 'record_versions', 'jobs', 'job_items', 'kv', 'chats', 'reminders', 'usage']) {
      ok(names.includes(t), `tablo var: ${t}`);
    }
    const watchColumns = await d.all<{ name: string }>('PRAGMA table_info(watchlist)');
    for (const column of ['thresholdValue', 'thresholdUnit', 'thresholdDirection', 'baselineValue', 'baselineUnit', 'lastNotifiedValue', 'lastSpokenValue', 'lastSpokenAt']) {
      ok(watchColumns.some((item) => item.name === column), `watchlist kolonu var: ${column}`);
    }
    const reminderColumns = await d.all<{ name: string }>('PRAGMA table_info(reminders)');
    for (const column of ['timezone', 'deliveryMode']) ok(reminderColumns.some((item) => item.name === column), `reminders kolonu var: ${column}`);
    const routineColumns = await d.all<{ name: string }>('PRAGMA table_info(routines)');
    ok(routineColumns.some((item) => item.name === 'delivery'), 'routines delivery kolonu var');
    const recordColumns = await d.all<{ name: string }>('PRAGMA table_info(records)');
    ok(recordColumns.some((item) => item.name === 'taskStatus'), 'records görev durumu kolonu var');
    const repaired = createNodeDriver();
    await migrate(repaired);
    await repaired.exec('DROP TABLE kv; DROP TABLE jobs; DROP TABLE job_items;');
    eq((await ensureSchema(repaired)).sort(), ['jobs', 'job_items', 'kv'].sort(), 'güncel DB’de eksik tablolar mevcut ALTER kolonlarıyla onarılır');
    eq(await ensureSchema(repaired), [], 'şema onarımı ikinci kez idempotent');
    const columnsLegacy = createNodeDriver();
    for (const migration of MIGRATIONS.filter((item) => item.version <= 6)) await columnsLegacy.exec(migration.sql);
    await columnsLegacy.exec('PRAGMA user_version = 7');
    await columnsLegacy.run("INSERT INTO records (id, type, title, body, meta, version, createdAt, updatedAt, archived, deletedAt) VALUES ('repair-task','task','Repair görev','',NULL,1,1,1,0,NULL)");
    const missingColumns = await ensureSchema(columnsLegacy);
    ok(missingColumns.includes('watchlist.lastspokenvalue') && missingColumns.includes('observation_logs.sourceurl'), 'sürüm yüksek olsa da eksik v7 kolonları tespit edilir');
    eq(await ensureSchema(columnsLegacy), [], 'eksik kolon onarımı ikinci kez idempotent');
    const v7 = await columnsLegacy.all<{ name: string }>('PRAGMA table_info(observation_logs)');
    ok(v7.some((item) => item.name === 'sourceUrl') && v7.some((item) => item.name === 'measurementAt'), 'kaynak ve ölçüm zamanı kolonları gerçekten eklenir');
    const v8 = await columnsLegacy.all<{ name: string }>('PRAGMA table_info(records)');
    ok(v8.some((item) => item.name === 'taskStatus'), 'eksik v8 görev durumu kolonu da sürüm onarımında eklenir');
    eq((await getRecord(columnsLegacy, 'repair-task'))?.taskStatus, 'open', 'v8 şema onarımı mevcut görevi açık duruma getirir');
    eq((await listRecords(columnsLegacy, { type: 'task', taskStatus: 'open' })).map((item) => item.id), ['repair-task'], 'onarılmış eski görev açık filtresinde görünür');
    columnsLegacy.close(); repaired.close(); d.close();

    const legacy = createNodeDriver();
    for (const migration of MIGRATIONS.filter((item) => item.version <= 3)) await legacy.exec(migration.sql);
    await legacy.exec('PRAGMA user_version = 3');
    await legacy.run("INSERT INTO watchlist (id, query, source, intervalMinutes, alertThreshold, createdAt) VALUES ('old-watch','dolar','web',60,'değişirse',1)");
    await legacy.run("INSERT INTO routines (id, name, description, icon, triggerType, actions, createdAt) VALUES ('old-routine','Eski rutin','açıklama','timer','time','[]',1)");
    await legacy.run("INSERT INTO reminders (id, text, dueAt, done, createdAt) VALUES ('old-reminder','Eski hatırlatıcı',1000,0,1)");
    await legacy.run("INSERT INTO records (id, type, title, body, meta, version, createdAt, updatedAt, archived, deletedAt) VALUES ('old-task','task','Eski görev','',NULL,1,1,1,0,NULL)");
    await migrate(legacy);
    const oldWatchColumns = await legacy.all<any>('SELECT * FROM watchlist WHERE id = ?', ['old-watch']);
    eq(oldWatchColumns[0]?.thresholdValue, null, 'v3 watch eşiksiz/null güvenli varsayılanla korunur');
    eq(oldWatchColumns[0]?.alertThreshold, 'değişirse', 'v3 metin eşiği korunur');
    const oldRoutine = await legacy.one<any>('SELECT * FROM routines WHERE id = ?', ['old-routine']);
    eq(oldRoutine?.lastStatus, 'never', 'v3 rutin geçmişsiz durumla korunur');
    eq(oldRoutine?.lastError, null, 'v3 rutin hata alanı boş varsayılan');
    eq(oldRoutine?.delivery, null, 'v3 rutin teslimi eski davranış için boş kalır');
    const oldReminder = await legacy.one<any>('SELECT * FROM reminders WHERE id = ?', ['old-reminder']);
    eq(oldReminder?.timezone, null, 'v3 hatırlatıcı zaman dilimi boş kalır');
    eq(oldReminder?.deliveryMode, null, 'v3 hatırlatıcı teslimi eski davranış için boş kalır');
    eq((await getRecord(legacy, 'old-task'))?.taskStatus, 'open', 'v7’den yükselen eski görev açık duruma çevrilir');
    eq((await listRecords(legacy, { type: 'task', taskStatus: 'open' })).map((item) => item.id), ['old-task'], 'eski görev açık filtresinde görünür');
    legacy.close();
  }

  /* ------------------------------------------------- pendingMigrations --- */
  console.log('\n[pendingMigrations]');
  const allVersions = MIGRATIONS.map((m) => m.version);
  eq(pendingMigrations(0).map((m) => m.version), allVersions, 'v0 → tümü');
  // Bir sürümden sonrası: o sürümden büyük olanlar
  const afterV1 = allVersions.filter((v) => v > 1);
  eq(pendingMigrations(1).map((m) => m.version), afterV1, 'v1 → sonrası');
  eq(pendingMigrations(SCHEMA_VERSION).map((m) => m.version), [], 'güncel → []');
  eq(pendingMigrations(SCHEMA_VERSION + 7).map((m) => m.version), [], 'ileri sürüm → []');
  ok(!schemaCompatible(SCHEMA_VERSION + 1).ok, 'ileri DB sürümü uyumsuz sayılır');
  ok(schemaCompatible(SCHEMA_VERSION).ok, 'aynı sürüm uyumlu');
  ok(schemaCompatible(1).ok, 'eski sürüm uyumlu (migrasyon bekler)');

  /* ------------------------------------------------------------ kayıt --- */
  console.log('\n[kayıt oluştur / oku / listele]');
  {
    const d = createNodeDriver();
    await migrate(d);

    const rec = await createRecord(d, { type: 'note', title: 'İlk not', body: 'içerik', now: 1000 });
    eq(rec.version, 1, 'yeni kayıt v1');
    eq(rec.archived, false, 'yeni kayıt arşivsiz');

    const got = await getRecord(d, rec.id);
    eq(got?.title, 'İlk not', 'okunan başlık');
    eq(got?.body, 'içerik', 'okunan gövde');

    // ATOMİKLİK: kayıt ile v1 sürüm izi aynı tx'te yazılır. İz olmadan
    // kayıt kalırsa kayıt sonradan geri alınamaz — bu yüzden iz ZORUNLU.
    const v1 = await listVersions(d, rec.id);
    eq(v1.length, 1, 'createRecord: v1 sürüm izi yazıldı');
    eq(v1[0].version, 1, 'iz v1');
    const snap = JSON.parse(String((v1[0] as any).snapshot));
    eq(snap.title, 'İlk not', 'v1 anlık görüntüsü başlığı taşıyor');
    eq(snap.body, 'içerik', 'v1 anlık görüntüsü gövdeyi taşıyor');

    const task = await createRecord(d, { type: 'task', title: 'Görev', now: 2000 });
    await createRecord(d, { type: 'note', title: 'İkinci not', now: 3000 });

    eq(task.taskStatus, 'open', 'yeni görev açık başlar');
    eq((await listRecords(d, { type: 'task', taskStatus: 'open' })).length, 1, 'açık görev filtresi çalışır');
    eq((await listRecords(d, { type: 'task', taskStatus: 'done' })).length, 0, 'tamamlanmış görev filtresi boş başlar');
    const doneTask = await updateRecord(d, task.id, { taskStatus: 'done' }, task.version, 'test', 2500);
    eq(doneTask.record?.taskStatus, 'done', 'görev durumu sürümlü güncellenir');
    eq((await listRecords(d, { type: 'task', taskStatus: 'done' })).length, 1, 'tamamlanmış görev filtresi çalışır');
    eq((await listRecords(d, { type: 'task', taskStatus: 'open' })).length, 0, 'tamamlanan görev açık filtresinden çıkar');
    eq((await searchRecords(d, 'Görev', 10, { type: 'task', taskStatus: 'done' })).map((item) => item.id), [task.id], 'arama görev durumuna göre filtrelenir');
    eq((await searchRecords(d, 'Görev', 10, { type: 'task', taskStatus: 'open' })).length, 0, 'arama açık filtresi tamamlanmış görevi içermez');
    const taskRestore = await restoreVersion(d, task.id, 1, 2, 2600);
    eq(taskRestore.record?.taskStatus, 'open', 'görev durumu sürüm geri yüklemesinde korunur');
    eq(taskRestore.record?.version, 3, 'görev durumunu geri alma yeni sürüm oluşturur');

    eq((await listRecords(d)).length, 3, 'tüm kayıtlar: 3');
    eq((await listRecords(d, { type: 'note' })).length, 2, 'note filtresi: 2');
    eq((await listRecords(d, { type: 'task' })).length, 1, 'task filtresi: 1');
    eq((await listRecords(d, { type: 'note' }))[0].title, 'İkinci not', 'en yeni önce sıralı');

    eq((await searchRecords(d, 'ilk')).length, 1, 'LIKE arama: "ilk" 1 sonuç');
    eq((await searchRecords(d, 'İLK')).length, 1, 'LIKE büyük/küçük harf');
    eq((await searchRecords(d, '')).length, 0, 'boş arama 0 döner');

    // geçersiz tür reddedilir
    let threw = false;
    try {
      await createRecord(d, { type: 'hacker' as any, title: 'x' });
    } catch {
      threw = true;
    }
    ok(threw, 'geçersiz kayıt türü reddedilir');
    ok(isRecordType('note') && !isRecordType('x'), 'isRecordType doğru');

    d.close();
  }

  /* ----------------------------------------------- koşullu güncelleme --- */
  console.log('\n[güncelleme + çakışma]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'A', body: 'eski', now: 1000 });

    // doğru sürümle güncelle
    const u1 = await updateRecord(d, rec.id, { body: 'yeni' }, 1, 'test', 2000);
    ok(u1.ok, 'v1 ile güncelleme başarılı');
    eq(u1.record?.version, 2, 'güncelleme sonrası v2');
    eq(u1.record?.body, 'yeni', 'gövde değişti');

    // BAYAT sürümle güncelleme → çakışma, veri EZİLMEZ
    const u2 = await updateRecord(d, rec.id, { body: 'ezici' }, 1, 'test', 3000);
    ok(!u2.ok, 'bayat v1 ile güncelleme reddedilir');
    eq(u2.reason, 'conflict', 'sebep: conflict');
    const after = await getRecord(d, rec.id);
    eq(after?.body, 'yeni', 'çakışmada gövde EZİLMEDİ');

    // expectedVersion null → serbest güncelleme
    const u3 = await updateRecord(d, rec.id, { body: 'serbest' }, null, 'test', 4000);
    ok(u3.ok, 'null sürüm ile güncelleme serbest');
    eq(u3.record?.version, 3, 'v3');

    // değişiklik yoksa sürüm ARTMAMALI
    const u4 = await updateRecord(d, rec.id, { body: 'serbest' }, 3, 'test', 5000);
    ok(u4.ok, 'aynı içerik güncellemesi ok');
    eq(u4.record?.version, 3, 'değişiklik yoksa sürüm artmaz');

    // olmayan kayıt
    const u5 = await updateRecord(d, 'yok', { body: 'x' }, 1, 'test', 6000);
    eq(u5.reason, 'not_found', 'olmayan kayıt: not_found');

    d.close();
  }

  /* ---------------------------------------------- snapshot + restore --- */
  console.log('\n[snapshot / geri alma]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'Sürüm', body: 'v1-gövde', now: 1000 });

    await updateRecord(d, rec.id, { body: 'v2-gövde' }, 1, 'test', 2000);
    await updateRecord(d, rec.id, { body: 'v3-gövde' }, 2, 'test', 3000);

    const versions = await listVersions(d, rec.id);
    eq(versions.length, 2, 'iki snapshot var (v1, v2)');
    eq(versions.map((v) => v.version).sort(), [1, 2], 'snapshot sürümleri 1 ve 2');
    eq(versions.find((v) => v.version === 1)?.source, 'test', 'snapshot kaynağı kaydedildi');

    // v1'e geri dön → YENİ sürüm 4 olmalı, geçmiş bozulmamalı
    const r1 = await restoreVersion(d, rec.id, 1, 3, 4000);
    ok(r1.ok, 'v1 restore başarılı');
    eq(r1.record?.version, 4, 'geri alma YENİ sürüm 4 olarak yazıldı');
    eq(r1.record?.body, 'v1-gövde', 'gövde v1 içeriği');

    // geçmiş hâlâ duruyor mu
    eq((await listVersions(d, rec.id)).length, 3, 'geçmiş 3 snapshot (silinmedi)');

    // geri almanın geri alınması → v3 içeriğine dönüş mümkün
    const r2 = await restoreVersion(d, rec.id, 3, 4, 5000);
    ok(r2.ok, 'geri almanın geri alınması (redo) çalışır');
    eq(r2.record?.body, 'v3-gövde', 'v3 içeriğine döndü');
    eq(r2.record?.version, 5, 'yeni sürüm 5');

    // bayat sürümle restore → çakışma
    const r3 = await restoreVersion(d, rec.id, 1, 4, 6000);
    ok(!r3.ok, 'bayat sürümle restore reddedilir');
    eq(r3.reason, 'conflict', 'restore çakışması');

    // olmayan sürüm
    const r4 = await restoreVersion(d, rec.id, 99, null, 7000);
    eq(r4.reason, 'version_not_found', 'olmayan sürüm');

    d.close();
  }

  /* ----------------------------------------------- transaction rollback */
  console.log('\n[transaction rollback]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'T', body: 'orijinal', now: 1000 });

    // tx içinde hata → ne snapshot ne güncelleme kalmalı
    let threw = false;
    try {
      await d.tx(async (t) => {
        await t.run(
          `INSERT INTO record_versions (recordId, version, snapshot, at, source) VALUES (?,?,?,?,?)`,
          [rec.id, 1, '{"body":"sahte"}', 2000, 'rollback-test']
        );
        await t.run(`UPDATE records SET body = 'bozuk' WHERE id = ?`, [rec.id]);
        throw new Error('test hatası');
      });
    } catch {
      threw = true;
    }
    ok(threw, 'tx hata fırlattı');
    const after = await getRecord(d, rec.id);
    eq(after?.body, 'orijinal', 'rollback: gövde korunuyor');
    eq(after?.version, 1, 'rollback: sürüm korunuyor');
    // createRecord artık v1 izini de yazar (atomik). Rollback sonrası
    // geriye YALNIZ o meşru v1 kalmalı; testin yazdığı sahte iz kalmamalı.
    const versAfter = await listVersions(d, rec.id);
    eq(versAfter.length, 1, 'rollback: yalnız v1 izi kalıyor');
    ok(
      !versAfter.some((v) => String((v as any).snapshot ?? '').includes('sahte')),
      'rollback: sahte snapshot yazılmadı'
    );

    d.close();
  }

  /* ---------------------------------------------- yumuşak silme / diff */
  console.log('\n[silme ve diff]');
  {
    const d = createNodeDriver();
    await migrate(d);
    const rec = await createRecord(d, { type: 'note', title: 'Sil', body: 'x', now: 1000 });

    const del = await softDeleteRecord(d, rec.id, 1, 2000);
    ok(del.ok, 'yumuşak silme ok');
    const gone = await getRecord(d, rec.id);
    ok(gone?.deletedAt != null, 'deletedAt işaretlendi');
    ok(gone != null, 'kayıt DB\'den silinmedi (geri alınabilir)');
    eq((await listRecords(d)).length, 0, 'liste silinmişi göstermez');
    eq((await listRecords(d, { includeDeleted: true })).length, 1, 'includeDeleted ile görünür');

    // silinmiş kaydı güncelleme reddedilir
    const u = await updateRecord(d, rec.id, { body: 'yeni' }, null, 'test', 3000);
    eq(u.reason, 'deleted', 'silinmiş kayıt güncellenemez');

    // diff
    const base = { ...rec, version: 1, deletedAt: null };
    const changes = diffRecord(base as any, { title: 'Yeni', body: 'x' });
    eq(changes.length, 1, 'diff: 1 değişiklik');
    eq(changes[0].field, 'title', 'diff alanı: title');
    ok(describeChanges(changes)?.includes('Yeni'), 'describeChanges okunur metin');
    eq(describeChanges([]), null, 'değişiklik yoksa null');

    d.close();
  }

  /* ------------------------------------------------- özet */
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
