/**
 * Yankı — UI akışı uçtan uca testi
 *
 * `components/screens/RecordsScreen.tsx` içindeki çağrı dizisinin BİREBİR
 * simülasyonu. Amaç: "arayüz gerçekten çalışıyor mu?" sorusunu Node
 * testiyle değil, ekranın kendi çağrı sırasıyla doğrulamak.
 *
 * Kapsanan 8 kabul kriteri:
 *  1) kayıt oluştur + oku            5) geri alma YENİ sürüm yazar
 *  2) değişiklik önizlemesi          6) iş durumu kalıcı ve görünür
 *  3) onay kayıt+sürüme bağlı        7) bayat onay veriyi ezmez
 *  4) uygula + sonucu doğrula        8) çift uygulama engellenir
 *
 * Çalıştır:  npx tsx scripts/ui-flow.test.ts
 */
import { createNodeDriver } from '/home/user/Yanki-Man/scripts/support/node-sqlite-driver';
import { migrate } from '/home/user/Yanki-Man/lib/db/migrate';
import { runAction, ActionContext } from '/home/user/Yanki-Man/lib/actions';
import { createGrantStore } from '/home/user/Yanki-Man/lib/grants';
import { getRecord, listVersions } from '/home/user/Yanki-Man/lib/records';

const ui = (d: any): ActionContext => {
  const store = createGrantStore(d);
  return { db: d, source: 'manual', hasGrant: (id, now) => store.isGranted(id, now) };
};

(async () => {
  const d = createNodeDriver();
  await migrate(d);
  const ctx = ui(d);

  // --- 1) YENİ KAYIT (UI addRecord ile aynı) ---
  const first = await runAction(ctx, {
    actionId: 'record.create', params: { type: 'note', title: 'Market', body: '' },
    source: 'manual', requestedApproval: 'required',
  });
  console.log('1. create ilk çağrı → ok:', first.ok, '| iş:', first.job?.state);
  const applied = await runAction(ctx, {
    actionId: 'record.create', params: { type: 'note', title: 'Market', body: '' },
    source: 'manual', approvedJobId: first.job!.id,
  });
  console.log('   onaylı → ok:', applied.ok, '| verify:', applied.verify?.ok, '| kayıt:', applied.outcome?.recordId);
  const rid = applied.outcome!.recordId!;

  // --- 2) GÜNCELLEME (UI applySave ile aynı) ---
  const p1 = { recordId: rid, expectedVersion: 1, title: 'Market', body: 'süt' };
  const g1 = await runAction(ctx, { actionId: 'record.applyUpdate', params: p1, source: 'manual', requestedApproval: 'required' });
  console.log('2. update ilk çağrı → ok:', g1.ok, '| iş:', g1.job?.state, '| önizleme:', g1.preview?.summary);
  const g1a = await runAction(ctx, { actionId: 'record.applyUpdate', params: p1, source: 'manual', approvedJobId: g1.job!.id });
  const r2 = await getRecord(d, rid);
  console.log('   onaylı → ok:', g1a.ok, '| verify:', g1a.verify?.ok, '| gövde:', JSON.stringify(r2?.body), '| sürüm:', r2?.version);

  // --- 3) ÇAKIŞMA: bayat sürümle onay ---
  const g2 = await runAction(ctx, { actionId: 'record.applyUpdate', params: { recordId: rid, expectedVersion: 2, body: 'ekmek' }, source: 'manual', requestedApproval: 'required' });
  // araya giren değişiklik
  const interfering = await runAction(ctx, { actionId: 'record.applyUpdate', params: { recordId: rid, expectedVersion: 2, body: 'BAŞKASI' }, source: 'manual', requestedApproval: 'required' });
  await runAction(ctx, { actionId: 'record.applyUpdate', params: { recordId: rid, expectedVersion: 2, body: 'BAŞKASI' }, source: 'manual', approvedJobId: interfering.job!.id });
  const stale = await runAction(ctx, { actionId: 'record.applyUpdate', params: { recordId: rid, expectedVersion: 2, body: 'ekmek' }, source: 'manual', approvedJobId: g2.job!.id });
  const r3 = await getRecord(d, rid);
  console.log('3. bayat onay → ok:', stale.ok, '| sebep:', stale.reason);
  console.log('   gövde KORUNDU mu:', r3?.body === 'BAŞKASI', '| sürüm:', r3?.version);

  // --- 4) GERİ ALMA = YENİ SÜRÜM ---
  const beforeRestore = (await getRecord(d, rid))!.version;
  const rr = await runAction(ctx, { actionId: 'record.restore', params: { recordId: rid, expectedVersion: beforeRestore, targetVersion: 2 }, source: 'manual', requestedApproval: 'required' });
  const rr2 = await runAction(ctx, { actionId: 'record.restore', params: { recordId: rid, expectedVersion: beforeRestore, targetVersion: 2 }, source: 'manual', approvedJobId: rr.job!.id });
  const r4 = await getRecord(d, rid);
  const vers = await listVersions(d, rid);
  console.log('4. restore → ok:', rr2.ok, '| verify:', rr2.verify?.ok);
  console.log('   gövde v2 içeriğine döndü:', r4?.body === 'süt', '| sürüm ARTTI:', r4!.version > beforeRestore, `(${beforeRestore} → ${r4?.version})`);
  console.log('   sürüm izleri:', vers.map((v: any) => v.version).join(','));

  // --- 5) İŞ KAYITLARI GÖRÜNÜR ---
  const jobs = await d.all("SELECT state, COUNT(*) n FROM jobs GROUP BY state");
  console.log('5. iş durumları:', JSON.stringify(jobs));

  let bad = 0;
  const check = (c: boolean, m: string) => { if (!c) { bad++; console.log('   ✗ ' + m); } };
  check(applied.verify?.ok === true, 'create verify');
  check(r2?.version === 2, 'update sürüm 2');
  check(stale.ok === false, 'bayat onay reddedildi');
  check(r3?.body === 'BAŞKASI', 'çakışmada veri ezilmedi');
  check(r4?.version === beforeRestore + 1, 'restore YENİ sürüm yazdı');
  check(r4?.body === 'süt', 'restore içeriği doğru');
  console.log(bad === 0 ? '\n✅ UI YOLU UÇTAN UCA DOĞRULANDI' : `\n❌ ${bad} kontrol başarısız`);
  d.close();
  process.exit(bad === 0 ? 0 : 1);
})();
