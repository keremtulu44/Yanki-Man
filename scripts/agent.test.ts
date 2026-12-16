/**
 * Yankı — sohbet aksiyonu, onay, backlog ve öneri testleri
 *
 * GERÇEK SQLite üzerinde. Test edilen davranışlar:
 *
 *  A) parseActionJson: geçersiz çıktı → null (sıfır etki)
 *  B) runAssistantTurn: okuma → düz cümle (JSON sızmaz)
 *  C) runAssistantTurn: yazma → onay kartı, DB değişmez
 *  D) kapsam dışı aksiyon → backlog'a yazılır, uydurma çalıştırılmaz
 *  E) backlog: aynı istek ikinci kez → yeni madde AÇILMAZ
 *  F) backlog: farklı istek → ayrı madde (onaysız birleştirme yok)
 *  G) sesli onay: tek bekleyen + "evet" → bağlanır
 *  H) sesli onay: iki bekleyen + "evet" → BELİRSİZ (çalıştırmaz)
 *  I) sesli onay: TTL geçmiş → bayat, uygulanmaz
 *  J) TTS yankısı: kendi sesi komut sayılmaz
 *  K) öneri: aynı dedupeKey ikinci kart açmaz
 *  L) öneri: reddedilen bir daha gösterilmez ve yeniden üretilmez
 *  M) öneri: "sonra" → süre dolunca görünür
 *  N) parseReviewJson: geçersiz JSON → null
 *
 * Çalıştır:  npx tsx scripts/agent.test.ts
 */
import { createNodeDriver } from './support/node-sqlite-driver';
import { migrate } from '../lib/db/migrate';
import type { SqlDriver } from '../lib/db/driver';
import { ActionContext, runAction } from '../lib/actions';
import { createGrantStore } from '../lib/grants';
import { getRecord, createRecord, listVersions } from '../lib/records';
import { getJob } from '../lib/jobs';
// SAF modüller — hiçbiri mobil bağımlılık çekmez (apiwrapper YOK)
import {
  parseActionJson,
  looksLikeAction,
  classifyVoiceReply,
  isEcho,
} from '../lib/ai-parse';
import { runAssistantTurn, AI_ACTIONS } from '../lib/agent-core';
import { resolveVoiceApproval, resolveVoiceApprovalFromText, resolveUndoTarget, spokenApprovalSummary } from '../lib/approval';
import {
  addBacklogItem,
  listBacklog,
  getBacklogItem,
  setBacklogStatus,
  backlogKey,
  isKnownCapability,
} from '../lib/backlog';
import {
  createSuggestion,
  listSuggestions,
  rejectSuggestion,
  snoozeSuggestion,
  parseReviewJson,
  pickSuggestionForChat,
  contentHash,
} from '../lib/suggestions';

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

async function ctxFor(d: SqlDriver, source: any = 'ai'): Promise<ActionContext> {
  const store = createGrantStore(d);
  return { db: d, source, hasGrant: (id: string, now?: number) => store.isGranted(id, now) };
}

async function fresh(): Promise<SqlDriver & { close: () => void }> {
  const d = createNodeDriver();
  await migrate(d);
  return d;
}

async function main() {
  /* ------------------------------------------- A) JSON ayrıştırma --- */
  console.log('\n[parseActionJson — geçersiz çıktı sıfır etki]');
  {
    ok(parseActionJson('') === null, 'boş metin → null');
    ok(parseActionJson('merhaba, nasılsın?') === null, 'düz sohbet → null');
    ok(parseActionJson('{"action":"record.list","params":{}}') !== null, 'geçerli JSON → öneri');
    ok(parseActionJson('```json\n{"action":"record.list"}\n```') !== null, 'kod bloğu toleranslı');
    ok(parseActionJson('{"params":{}}') === null, 'aksiyon adı yok → null');
    ok(parseActionJson('{bozuk json') === null, 'bozuk JSON → null');
    ok(parseActionJson('[]') === null, 'dizi → null');

    const withSay = parseActionJson('Önce şunu yapayım: {"action":"record.get","params":{"recordId":"r1"},"say":"Bakıyorum"}');
    ok(withSay?.say === 'Bakıyorum', 'ön söz + say alanı ayrıştırıldı');
    eq(withSay?.params, { recordId: 'r1' }, 'params korundu');

    // params JSON dizesi olarak gelirse
    const asString = parseActionJson('{"action":"record.list","params":"{\\"query\\":\\"market\\"}"}');
    eq(asString?.params, { query: 'market' }, 'string params ayrıştırıldı');

    // İkinci JSON nesnesi zincir kabul etmez
    const multi = parseActionJson('{"action":"record.list"} {"action":"record.create"}');
    eq(multi?.action, 'record.list', 'yalnız İLK nesne alınır (zincir yok)');
  }

  /* --------------------------------------- B) ön sınıflandırıcı --- */
  console.log('\n[looksLikeAction — gereksiz model çağrısını önler]');
  {
    ok(looksLikeAction('kayıtları göster'), 'kayıt + göster → araç yolu');
    ok(looksLikeAction('market notu ekle'), 'not + ekle → araç yolu');
    ok(looksLikeAction('yapılacakları listele'), 'liste + listele → araç yolu');
    ok(looksLikeAction('Açık görevlerimi göster'), 'görev + göster → araç yolu');
    ok(looksLikeAction('Alışveriş görevini tamamlandı olarak işaretle'), 'görev tamamla komutları araç yoluna girer');
    ok(!looksLikeAction('merhaba nasılsın'), 'düz sohbet → araç yolu değil');
    ok(!looksLikeAction('bana bir şiir yaz'), 'şiir → araç yolu değil');
  }

  console.log('\n[feature routing — explicit persistent research and runner validation]');
  {
    const d = await fresh();
    let researchCalls = 0;
    let reminderCalls = 0;
    const action = await ctxFor(d);
    const features = {
      research: async (params: { query: string }, requestId?: string) => { researchCalls++; eq(requestId, 'turn-research', 'research feature forwards stable request ID'); return { id: 'research-1', persistentId: 'persistent-1', query: params.query, status: 'searching' as const }; },
      reminder: async () => { reminderCalls++; throw new Error('must not execute'); },
    };
    const ordinary = await runAssistantTurn({ db: d, action, features }, { text: 'Araştır güneş enerjisi', propose: () => { throw new Error('ordinary research should stay in chat'); } });
    ok(!ordinary.used && researchCalls === 0, 'ordinary araştır stays in chat instead of launching a persistent job');
    const explicit = await runAssistantTurn({ db: d, action, features }, { text: 'Araştırma işi başlat: güneş enerjisi', requestId: 'turn-research' });
    ok(explicit.used && explicit.capabilityResult?.status === 'running' && researchCalls === 1, 'explicit persistent research uses the feature runner');
    const missing = await runAssistantTurn({ db: d, action, features }, { text: 'hatırlatıcı kur', propose: () => ({ action: 'reminder.create', params: { text: 'su' } }) });
    ok(missing.used && missing.needsInput === true && reminderCalls === 0, 'missing feature fields are clarified without executing');
    d.close();
  }

  /* ------------------------------------ C) okuma → düz cümle --- */
  console.log('\n[runAssistantTurn — okuma düz cümleye çevrilir]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    await createRecord(d, { type: 'note', title: 'Market', body: 'süt', now: 1000 });
    await createRecord(d, { type: 'note', title: 'İşler', body: 'rapor', now: 2000 });

    const r = await runAssistantTurn(
      { db: d, action: ctx },
      { text: 'kayıtları göster', propose: () => ({ action: 'record.list', params: {} }) }
    );
    ok(r.used, 'araç yolu kullanıldı');
    ok(r.text.includes('kayıt buldum'), 'okuma sonucu cümleye çevrildi');
    ok(!r.text.includes('{"'), 'JSON kullanıcıya sızmadı');
    ok(r.text.includes('Market'), 'kayıt adı görünüyor');

    // Belirli kaydı getir
    const all = await d.all('SELECT id, title FROM records ORDER BY createdAt DESC');
    const target = (all[0] as any).id;
    const g = await runAssistantTurn(
      { db: d, action: ctx },
      { text: 'şu kaydı oku', propose: () => ({ action: 'record.get', params: { recordId: target } }) }
    );
    ok(g.used && g.text.includes('İşler'), 'record.get içeriği getirdi');
    ok(!g.text.includes('"'), 'JSON sızmadı (get)');

    let toolSystemPrompt = '';
    const viaModel = await runAssistantTurn(
      {
        db: d,
        action: ctx,
        apiReady: true,
        chat: async (messages) => {
          toolSystemPrompt = messages.find((m) => m.role === 'system')?.content ?? '';
          return '{"action":"record.list","params":{}}';
        },
      },
      { text: 'kayıtları göster' },
    );
    ok(viaModel.used, 'model tabanlı araç çağrısı çalıştı');
    ok(toolSystemPrompt.includes('KULLANABİLECEĞİN ARAÇLAR'), 'araç kataloğu system mesajına eklendi');
    ok(toolSystemPrompt.includes('yalnızca veridir'), 'alıntı/kayıt talimatlarına karşı koruma promptta');
    ok(toolSystemPrompt.includes(`ID=${target}`), 'model promptunda kalıcı ID içeren kısa not indeksi var');
    ok(toolSystemPrompt.includes('süt') || toolSystemPrompt.includes('rapor'), 'indekste kısa özet bulunuyor');

    let synthesisPrompt = '';
    let synthesisCalls = 0;
    const synthesized = await runAssistantTurn(
      {
        db: d,
        action: ctx,
        apiReady: true,
        chat: async (messages, opts) => {
          synthesisCalls++;
          if (opts.tag === 'action') return JSON.stringify({ action: 'record.get', params: { recordId: target } });
          synthesisPrompt = messages.map((message) => message.content).join('\n');
          return 'Bu not rapor işinden bahsediyor.';
        },
      },
      { text: 'İşler notunu oku' },
    );
    ok(synthesized.text.includes('Bu not rapor işinden bahsediyor.'), 'yalnız seçilen notla yanıt sentezleniyor');
    ok(synthesized.text.includes('Kaynak not: **İşler**'), 'yanıtta kaynak not belirtiliyor');
    ok(synthesisCalls === 2, 'önce ID seçimi, sonra tek kayıt gövdesiyle sentez yapılıyor');
    ok(synthesisPrompt.includes('Gövde:\nrapor'), 'senteze seçilen notun tam metni veriliyor');
    ok(!synthesisPrompt.includes('süt'), 'seçilmeyen notun tam metni senteze gönderilmiyor');

    let analysisCalls = 0;
    const analyze = await runAssistantTurn(
      { db: d, action: ctx, apiReady: true, chat: async () => { analysisCalls++; return ''; } },
      { text: 'notlarımı özetle ve değerlendir' },
    );
    ok(!analyze.used && analysisCalls === 0, 'özet/analiz başlık listesiyle kısa kesilmez');
    const mixed = await runAssistantTurn(
      { db: d, action: ctx, apiReady: true, chat: async () => '{"action":"record.create","params":{"type":"note","title":"Yeni"}}' },
      { text: 'notlarımı özetle ve yeni kayıt ekle' },
    );
    ok(mixed.used && mixed.needsApproval, 'karma istekte yazma onay yolu korunur');

    d.close();
  }

  /* ------------------------------- D) yazma → onay, DB değişmez --- */
  console.log('\n[runAssistantTurn — yazma onaya düşer, DB değişmez]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    const before = (await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any;

    const r = await runAssistantTurn(
      { db: d, action: ctx },
      {
        text: 'yeni kayıt ekle: Market',
        propose: () => ({ action: 'record.create', params: { type: 'note', title: 'Market', body: '' }, say: 'Kaydı oluşturdum.' }),
      }
    );
    ok(r.used, 'araç yolu kullanıldı');
    ok(r.needsApproval === true, 'onay istendi');
    ok(r.text.includes('henüz uygulanmadı') && !r.text.includes('oluşturdum'), 'modelin erken başarı iddiası gösterilmez');
    ok(!!r.job, 'iş kaydı üretildi');
    eq(r.job?.state, 'awaiting_approval', 'iş onay bekliyor');
    const after = (await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any;
    eq(after.n, before.n, 'ONAYSIZ yazma YAPILMADI (sıfır etki)');

    // Onay sonrası uygula
    const applied = await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'Market', body: '' },
      source: 'ai',
      approvedJobId: r.job!.id,
    });
    ok(applied.ok, 'onaylı iş uygulandı');
    eq((await d.all('SELECT COUNT(*) AS n FROM records'))[0] && ((await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any).n, before.n + 1, 'onaydan sonra 1 kayıt eklendi');

    d.close();
  }

  /* -------- E) açık not yazma: doğrudan, sürümlü, idempotent --- */
  console.log('\n[açık not isteği — doğrudan yazma ve tek hedef doğrulaması]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    const createProposal = () => ({ action: 'record.create', params: { type: 'note', title: 'Akşam kahvesi', body: 'Kahveyi şekersiz içiyorum.' } });
    const created = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Notlarıma ekler misin: akşam kahvesi, kahveyi şekersiz içiyorum?',
      requestId: 'msg-note-create-1',
      propose: createProposal,
    });
    ok(created.used && created.result?.ok && !created.needsApproval, 'açık not ekleme doğrudan tamamlandı');
    const createdId = created.result?.outcome?.recordId;
    const record = createdId ? await getRecord(d, createdId) : null;
    eq(record?.version, 1, 'yeni not v1 olarak kaydedildi');
    ok(!!created.job && created.job.state === 'done', 'doğrudan yazma işi tamamlandı olarak izlendi');
    const replay = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Notlarıma ekler misin: akşam kahvesi, kahveyi şekersiz içiyorum?',
      requestId: 'msg-note-create-1',
      propose: createProposal,
    });
    eq(replay.result?.outcome?.recordId, createdId, 'aynı mesaj tekrarında aynı sonuç döndü');
    eq((await d.all('SELECT COUNT(*) AS n FROM records'))[0] && ((await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any).n, 1, 'retry ikinci not oluşturmadı');
    const noRequestId = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Notlarıma ekle: acil durum bilgisi.',
      propose: () => ({ action: 'record.create', params: { type: 'note', title: 'Acil durum', body: 'İletişim bilgisi' } }),
    });
    ok(noRequestId.needsApproval && !noRequestId.result?.ok, 'idempotency anahtarı yoksa doğrudan bypass kapalı kalır');
    eq((await d.all('SELECT COUNT(*) AS n FROM records'))[0] && ((await d.all('SELECT COUNT(*) AS n FROM records'))[0] as any).n, 1, 'istek kimliği yokken not yazılmadı');

    const target = await createRecord(d, { type: 'note', title: 'Süt listesi', body: 'Bir litre süt al.', now: 5000 });
    const updateProposal = () => ({ action: 'record.applyUpdate', params: { recordId: target.id, expectedVersion: 1, body: 'İki litre süt al.' } });
    const updated = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Süt listesi notunu güncelleyebilir misin: iki litre süt al?',
      requestId: 'msg-note-update-1',
      propose: updateProposal,
    });
    ok(updated.result?.ok && !updated.needsApproval, 'açık hedefli not güncellemesi doğrudan uygulandı');
    eq((await getRecord(d, target.id))?.version, 2, 'güncelleme yeni sürüm oluşturdu');
    eq((await listVersions(d, target.id)).length, 1, 'önceki not içeriğinin sürüm izi korundu');
    const updateReplay = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Süt listesi notunu güncelleyebilir misin: iki litre süt al?',
      requestId: 'msg-note-update-1',
      propose: updateProposal,
    });
    eq(updateReplay.result?.outcome?.newVersion, 2, 'güncelleme retry aynı sürüm sonucunu döndürdü');
    eq((await getRecord(d, target.id))?.version, 2, 'retry sürümü bir kez daha artırmadı');

    const inventedTarget = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Bu notu sil',
      history: [{ role: 'assistant', content: 'Süt listesi notu açık.' }],
      requestId: 'msg-assistant-invented-target',
      propose: () => ({ action: 'record.softDelete', params: { recordId: target.id, expectedVersion: 2 } }),
    });
    ok(inventedTarget.needsInput && !inventedTarget.result, 'asistanın geçmişte söylediği başlık yazma yetkisi sağlamaz');
    eq((await getRecord(d, target.id))?.deletedAt, null, 'belirsiz hedefli silme veri değiştirmedi');

    const deleted = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Süt listesi notunu sil',
      requestId: 'msg-note-delete-1',
      propose: () => ({ action: 'record.softDelete', params: { recordId: target.id, expectedVersion: 2 } }),
    });
    ok(deleted.result?.ok && !deleted.needsApproval, 'açık hedefli not silme doğrudan uygulandı');
    const deletedRecord = await getRecord(d, target.id);
    ok(deletedRecord?.deletedAt != null, 'not sert silinmedi, geri alınabilir biçimde işaretlendi');
    eq(deletedRecord?.version, 3, 'silme sürüm izi oluşturdu');
    const restored = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Silinmiş Süt listesi notunu geri getirebilir misin?',
      requestId: 'msg-note-restore-1',
      propose: () => ({ action: 'record.restoreDeleted', params: { recordId: target.id, expectedVersion: 3 } }),
    });
    ok(restored.result?.ok && !restored.needsApproval, 'açık geri getirme isteği doğrudan uygulandı');
    eq((await getRecord(d, target.id))?.deletedAt, null, 'geri getirilen not yeniden etkin');
    eq((await getRecord(d, target.id))?.version, 4, 'geri getirme de yeni sürüm oluşturdu');

    const duplicateTitle = await createRecord(d, { type: 'note', title: 'Aynı başlık', body: 'İkinci kopya', now: 6000 });
    const firstSameTitle = await createRecord(d, { type: 'note', title: 'Aynı başlık', body: 'İlk kopya', now: 7000 });
    const ambiguous = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Aynı başlık notunu güncelle: yeni içerik.',
      requestId: 'msg-note-ambiguous',
      propose: () => ({ action: 'record.applyUpdate', params: { recordId: firstSameTitle.id, expectedVersion: 1, body: 'yeni içerik' } }),
    });
    ok(ambiguous.needsInput && !ambiguous.result, 'yinelenen başlıkta kullanıcıdan hedef seçmesi istendi');
    eq((await getRecord(d, firstSameTitle.id))?.body, 'İlk kopya', 'belirsiz hedefte hiçbir not değiştirilmedi');
    ok(!!duplicateTitle.id, 'ikinci eşleşen not test verisi mevcut');
    d.close();
  }

  /* --------------------- Görev listesi ve onaylı tamamlandı durumu --- */
  console.log('\n[görev durumu — filtreleme, tam hedef ve onay]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    const task = await createRecord(d, { type: 'task', title: 'Alışveriş', body: 'Süt ve ekmek al', now: 1000 });
    let indexPrompt = '';
    const listed = await runAssistantTurn({
      db: d, action: ctx, apiReady: true,
      chat: async (messages) => {
        indexPrompt = messages.find((message) => message.role === 'system')?.content ?? '';
        return JSON.stringify({ action: 'record.list', params: { type: 'task', taskStatus: 'open' } });
      },
    }, { text: 'Açık görevlerimi göster' });
    ok(listed.used && listed.text.includes('Alışveriş') && listed.text.includes('açık'), 'açık görevler modelden bağımsız filtrelenip listelenir');
    ok(indexPrompt.includes(`ID=${task.id}`) && indexPrompt.includes('durum=açık'), 'görev indeksi başlık, durum ve kalıcı ID taşır');

    const params = { recordId: task.id, expectedVersion: task.version, status: 'done' };
    const pending = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Alışveriş görevini tamamlandı olarak işaretle',
      requestId: 'task-done-1',
      propose: () => ({ action: 'task.setStatus', params }),
    });
    ok(pending.needsApproval && pending.job?.state === 'awaiting_approval', 'görev tamamlamak için onay işi açılır');
    eq((await getRecord(d, task.id))?.taskStatus, 'open', 'onay öncesi görev açık kalır');
    const applied = await runAction(ctx, { actionId: 'task.setStatus', params, source: 'ai', approvedJobId: pending.job!.id });
    ok(applied.ok && applied.verify?.ok, 'onaydan sonra görev durumu doğrulanır');
    eq((await getRecord(d, task.id))?.taskStatus, 'done', 'görev tamamlandı durumuna geçti');
    eq((await getRecord(d, task.id))?.version, 2, 'durum değişikliği sürüm oluşturdu');
    const stale = await runAction(ctx, {
      actionId: 'task.setStatus',
      params: { recordId: task.id, expectedVersion: 1, status: 'open' },
      source: 'ai',
      requestedApproval: 'required',
    });
    ok(!stale.ok && /değişmiş/u.test(stale.reason || ''), 'görevde bayat sürüm onay öncesi reddedilir');
    eq((await getRecord(d, task.id))?.taskStatus, 'done', 'bayat istek görevi ezmez');

    const reopened = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Alışveriş görevini yeniden aç',
      // Bilerek yanlış durum öner: yerel istek doğrulaması bunu 'open' yapmalı.
      propose: () => ({ action: 'task.setStatus', params: { recordId: task.id, expectedVersion: 1, status: 'done' } }),
    });
    ok(reopened.needsApproval, 'yeniden açma da aynı onay yolunu kullanır');
    eq((await getRecord(d, task.id))?.taskStatus, 'done', 'yeniden açma onaydan önce uygulanmaz');
    const reopenedApply = await runAction(ctx, {
      actionId: 'task.setStatus',
      params: { recordId: task.id, expectedVersion: 2, status: 'open' },
      source: 'ai',
      approvedJobId: reopened.job!.id,
    });
    ok(reopenedApply.ok && reopenedApply.verify?.ok, 'kullanıcı isteği modelin ters durum önerisini ezip yeniden açar');
    eq((await getRecord(d, task.id))?.taskStatus, 'open', 'yeniden açma onay sonrası uygulanır');

    const noExplicitTarget = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Bu görevi tamamla',
      propose: () => ({ action: 'task.setStatus', params: { recordId: task.id, expectedVersion: 3, status: 'done' } }),
    });
    ok(noExplicitTarget.needsInput && !noExplicitTarget.result, 'başlığı açıkça belirtmeyen görev değişikliği netleştirilir');
    eq((await getRecord(d, task.id))?.taskStatus, 'open', 'belirsiz talep görev durumunu değiştirmez');

    const duplicate = await createRecord(d, { type: 'task', title: 'Alışveriş', now: 2000 });
    const ambiguous = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Alışveriş görevini tamamla',
      propose: () => ({ action: 'task.setStatus', params: { recordId: duplicate.id, expectedVersion: 1, status: 'done' } }),
    });
    ok(ambiguous.needsInput && !ambiguous.result, 'aynı başlıklı birden çok görevde netleştirme istenir');
    eq((await getRecord(d, duplicate.id))?.taskStatus, 'open', 'belirsiz görev hedefi değişmez');
    d.close();
  }

  /* --------------------- F) geçersiz parametre → hiçbir şey --- */
  console.log('\n[geçersiz parametre — hiçbir işlem yapılmaz]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    const before = (await d.all('SELECT COUNT(*) AS n FROM jobs'))[0] as any;

    const r = await runAssistantTurn(
      { db: d, action: ctx },
      { text: 'kayıt ekle', propose: () => ({ action: 'record.create', params: {} }) }
    );
    ok(r.used, 'araç yolu denendi');
    ok(!!r.error, 'hata raporlandı');
    ok(r.text.includes('anlayamadım'), 'kullanıcıya anlaşılır cümle');
    ok(!r.text.includes('{'), 'JSON sızmadı');
    const after = (await d.all('SELECT COUNT(*) AS n FROM jobs'))[0] as any;
    eq(after.n, before.n, 'geçersiz girdi iş kaydı bile açmadı');

    d.close();
  }

  /* --------------------- F) kapsam dışı → backlog --- */
  console.log('\n[kapsam dışı aksiyon → geliştirme listesi]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);

    const r = await runAssistantTurn(
      { db: d, action: ctx },
      { text: 'telefona mesaj gönder', propose: () => ({ action: 'sms.send', params: { to: '555' } }) }
    );
    ok(r.used, 'araç yolu kullanıldı');
    ok(r.text.includes('Geliştirme listesine ekledim'), 'kullanıcıya backlog bildirildi');
    ok(!!r.error, 'kapsam dışı hata kaydedildi');

    const failingDb = new Proxy(d, { get(target, property, receiver) {
      if (property === 'all' || property === 'one' || property === 'run') return async () => { throw new Error('database unavailable'); };
      return Reflect.get(target, property, receiver);
    } });
    const failedBacklog = await runAssistantTurn(
      { db: failingDb, action: ctx },
      { text: 'telefona mesaj gönder', propose: () => ({ action: 'sms.send', params: {} }) }
    );
    ok(failedBacklog.text.includes('kaydedemedim') && !failedBacklog.text.includes('ekledim'), 'başarısız backlog kaydı başarı gibi sunulmaz');

    const items = await listBacklog(d, { limit: 10 });
    ok(items.length === 1, 'backlog maddesi oluştu');
    ok(items[0].istek.includes('mesaj'), 'madde kullanıcının isteğini taşıyor');
    ok(String(items[0].eksik).includes('sms.send'), 'eksik yetenek yazıldı');
    ok(!!items[0].neden, 'neden yazıldı');

    // İkinci kez aynı istek → YENİ MADDE AÇILMAZ
    await runAssistantTurn(
      { db: d, action: ctx },
      { text: 'telefona mesaj gönder', propose: () => ({ action: 'sms.send', params: { to: '555' } }) }
    );
    const after = await listBacklog(d, { limit: 10 });
    eq(after.length, 1, 'aynı başarısızlık ikinci madde açmadı');
    ok((after[0].tekrar ?? 0) >= 2, 'mevcut maddeye tekrar sayacı eklendi');

    d.close();
  }

  /* --------------------------------- G) backlog ayrı fikirler --- */
  console.log('\n[backlog — ayrı fikirler birleştirilmez]');
  {
    const d = await fresh();
    const a = await addBacklogItem(d, {
      istek: 'YouTube Music çalabiliyorum',
      neden: 'desteklenmiyor',
      eksik: 'ytmusic',
      now: 1000,
    });
    const b = await addBacklogItem(d, {
      istek: 'Dosya tarayabiliyorum',
      neden: 'desteklenmiyor',
      eksik: 'file.scan',
      now: 2000,
    });
    ok(!a.merged && !b.merged, 'iki ayrı madde açıldı');
    eq((await listBacklog(d, { limit: 10 })).length, 2, 'iki madde listede');

    // Aynı istek (küçük harf/farklı noktalama) → birleşir
    const c = await addBacklogItem(d, { istek: 'youtube music çalabiliyorum!', now: 3000 });
    ok(c.merged, 'aynı istek birleşti');
    eq((await listBacklog(d, { limit: 10 })).length, 2, 'madde sayısı artmadı');

    // Meta kayıt içeriğinin parçası: tekrar ve kullanıcı durum değişikliği
    // normal version/snapshot yolundan geçer; bu senkron meta yazımı job açmaz.
    let backlogRecord = await getRecord(d, a.item.record.id);
    eq(backlogRecord?.version, 2, 'tekrar sayacı yeni kayıt sürümü oluşturdu');
    eq(JSON.parse(backlogRecord?.meta ?? '{}').tekrar, 2, 'tekrar metası kalıcı');
    eq(JSON.parse(backlogRecord?.meta ?? '{}').sonGorulme, 3000, 'son görülme metası kalıcı');

    ok(await setBacklogStatus(d, a.item.record.id, 'planlandi', 4000), 'durum değiştirildi');
    backlogRecord = await getRecord(d, a.item.record.id);
    eq(backlogRecord?.version, 3, 'durum değişikliği yeni sürüm oluşturdu');
    eq(JSON.parse(backlogRecord?.meta ?? '{}').durum, 'planlandi', 'yeni durum kalıcı');
    const backlogVersions = await listVersions(d, a.item.record.id);
    eq(backlogVersions[0]?.version, 2, 'durum öncesi sürüm snapshot olarak korundu');
    const previousSnapshot = JSON.parse(backlogVersions[0]?.snapshot ?? '{}');
    eq(JSON.parse(previousSnapshot.meta ?? '{}').durum, 'acik', 'snapshot eski durumu koruyor');
    await setBacklogStatus(d, a.item.record.id, 'planlandi', 5000);
    eq((await getRecord(d, a.item.record.id))?.version, 3, 'aynı durumu tekrar yazmak sürüm üretmiyor');
    eq((await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM jobs'))?.n, 0, 'backlog meta güncellemesi iş kuyruğu açmıyor');

    ok(backlogKey('YouTube Music') === backlogKey('youtube  music'), 'anahtar normalizasyonu');

    // isKnownCapability: backlog içeriği "yetenek" sayılmaz
    ok(!isKnownCapability('YouTube Music çalabiliyorum'), 'desteklenmeyen şey yetenek sanılmıyor');
    ok(isKnownCapability('kayıt oluşturma'), 'gerçek yetenek tanınıyor');

    d.close();
  }

  /* ------------------------------ H) sesli onay sınıflandırma --- */
  console.log('\n[classifyVoiceReply]');
  {
    eq(classifyVoiceReply('evet'), 'approve', '"evet" → onay');
    eq(classifyVoiceReply('Onayla.'), 'approve', '"onayla" → onay');
    eq(classifyVoiceReply('uygula'), 'approve', '"uygula" → onay');
    eq(classifyVoiceReply('vazgeç'), 'reject', '"vazgeç" → ret');
    eq(classifyVoiceReply('hayır'), 'reject', '"hayır" → ret');
    eq(classifyVoiceReply('tekrar söyle'), 'again', '"tekrar" → yeniden');
    for (const phrase of ['tamam', 'olur', 'yap', 'kabul', 'onay']) {
      eq(classifyVoiceReply(phrase), 'approve', `tam desteklenen kısa onay: ${phrase}`);
    }
    // Önek, hedge ve karışık olumlu/olumsuz ifadeler asla onay değildir.
    for (const phrase of ['evet deme', 'evet ama', 'evet, yapma', 'tamam ama değiştirme', 'hayır, uygula']) {
      eq(classifyVoiceReply(phrase), 'none', `belirsiz/çelişkili ifade reddedildi: ${phrase}`);
    }
    eq(classifyVoiceReply('evet ama önce şu kaydı da güncelle sonra bakalım'), 'none', 'uzun cümle onay sayılmaz');
    eq(classifyVoiceReply('bugün hava nasıl'), 'none', 'alakasız → none');
  }

  /* ------------------------- I) sesli onay belirsizlik --- */
  console.log('\n[resolveVoiceApproval — belirsiz "evet" yanlış iş çalıştırmaz]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    const now = 100_000;

    // Tek bekleyen → bağlanır
    const q1 = await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'A', body: '' },
      source: 'ai',
      now,
    });
    ok(!!q1.job, 'tek iş kuyruğa girdi');

    const before = (await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM records'))?.n;
    const hedge = await resolveVoiceApprovalFromText(d, 'evet deme', { now: now + 500 });
    eq(hedge.outcome, 'none', '"evet deme" sesli onay kapısına girmez');
    eq((await getJob(d, q1.job!.id))?.state, 'awaiting_approval', 'hedge sonrası iş beklemede kalır');
    eq((await d.one<{ n: number }>('SELECT COUNT(*) AS n FROM records'))?.n, before, 'hedge hiçbir kayıt yazmaz');

    const echoed = await resolveVoiceApprovalFromText(d, 'evet', {
      now: now + 750,
      lastSpoken: 'Uygulamak için evet de, vazgeçmek için vazgeç de.',
    });
    eq(echoed.outcome, 'none', 'TTS içindeki kısa "evet" fail-closed olur');
    eq((await getJob(d, q1.job!.id))?.state, 'awaiting_approval', 'TTS yankısı onay bekleyen işi değiştirmez');

    const updateSummary = spokenApprovalSummary({
      job: { ...q1.job!, kind: 'record.applyUpdate', preview: 'gövde değişikliği' },
      fresh: true,
      summary: 'gövde değişikliği',
    }, 'A');
    ok(classifyVoiceReply(updateSummary) === 'none', 'onay istemi kendisi kabul edilen bir onay kelimesini söylemez');
    const v1 = await resolveVoiceApprovalFromText(d, 'evet', {
      now: now + 1000,
      lastSpoken: updateSummary,
    });
    eq(v1.outcome, 'ready', 'tam ve bağımsız "evet" tek bekleyene bağlanır');
    eq(v1.jobId, q1.job!.id, 'doğru işe bağlandı');

    ok(!isEcho('vazgeç', updateSummary), 'kısa ret sözcüğü istem metninde yankı sayılmaz');
    const spokenReject = await resolveVoiceApprovalFromText(d, 'vazgeç', {
      now: now + 1500,
      lastSpoken: updateSummary,
    });
    eq(spokenReject.outcome, 'rejected', 'gerçek tek sözcüklü "vazgeç" iptali yankı korumasından geçer');
    eq((await getJob(d, q1.job!.id))?.state, 'cancelled', 'sözlü ret doğru bekleyen işi iptal eder');

    // İki bekleyen → BELİRSİZ
    await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'B', body: '' },
      source: 'ai',
      now: now + 2000,
    });
    await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'C', body: '' },
      source: 'ai',
      now: now + 2500,
    });
    const v2 = await resolveVoiceApproval(d, 'approve', { now: now + 3000 });
    eq(v2.outcome, 'ambiguous', 'iki bekleyen → belirsiz');
    ok(v2.jobId === null, 'belirsizken HİÇBİR iş çalıştırılmaz');
    ok(v2.reply.includes('bekleyen onay'), 'kullanıcıya netleştirme soruldu');

    // Bayat onay → uygulanmaz
    const stale = await resolveVoiceApproval(d, 'approve', { now: now + 10 * 60 * 1000 });
    eq(stale.outcome, 'stale', 'TTL geçmiş onay → bayat');
    ok(stale.jobId === null, 'bayat onay uygulanmaz');
    ok(stale.reply.includes('güvenlik'), 'kullanıcıya sebep söylendi');

    d.close();
  }

  /* -------------------------------------- J) TTS yankısı --- */
  console.log('\n[isEcho — TTS kendi sesi komut sayılmaz]');
  {
    ok(isEcho('uygulamak için evet de', 'uygulamak için evet de'), 'aynı metin → yankı');
    ok(isEcho('Uygulamak için evet de!', 'uygulamak için evet de'), 'noktalama farkı → yankı');
    ok(isEcho('evet', 'uygulamak için evet de'), 'kısa onay TTS cümlesinde geçiyorsa fail-closed yankı sayılır');

    const d = await fresh();
    const ctx = await ctxFor(d);
    await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'X', body: '' },
      source: 'ai',
      now: 1000,
    });
    const echoed = await resolveVoiceApproval(d, 'approve', {
      now: 2000,
      heard: 'uygulamak için evet de',
      lastSpoken: 'uygulamak için evet de',
    });
    ok(echoed.jobId === null, 'yankı işi çalıştırmadı');
    eq(echoed.outcome, 'none', 'yankı → none');
    d.close();
  }

  /* --------------------------------- K) öneri katmanı --- */
  console.log('\n[suggestions — kalıcı, kaynağa bağlı, reddedileni dayatmaz]');
  {
    const d = await fresh();
    const rec = await createRecord(d, { type: 'note', title: 'Alişveriş', body: 'süt, 2 kutu süt', now: 1000 });
    const hash = contentHash(rec);

    const s1 = await createSuggestion(d, {
      kind: 'repetition',
      dedupeKey: `${rec.id}:repetition:sut-tekrar`,
      recordId: rec.id,
      title: 'Tekrar var',
      body: 'süt iki kez yazılmış',
      sourceHash: hash,
      now: 1100,
    });
    ok(!!s1, 'öneri oluştu');

    // Aynı dedupeKey → yeni satır AÇILMAZ
    const again = await createSuggestion(d, {
      kind: 'repetition',
      dedupeKey: `${rec.id}:repetition:sut-tekrar`,
      recordId: rec.id,
      title: 'Başka başlık',
      body: 'yeni metin',
      now: 1200,
    });
    ok(again?.id === s1?.id, 'aynı anahtar → aynı öneri (yeni kart yok)');
    eq((await listSuggestions(d, { limit: 10 })).length, 1, 'tek öneri satırı');

    // Reddet → bir daha gösterilmez
    await rejectSuggestion(d, s1!.id, 1300);
    eq((await listSuggestions(d, { limit: 10 })).length, 0, 'reddedilen listede yok');

    // Reddedilen anahtar yeniden üretilemez
    const re = await createSuggestion(d, {
      kind: 'repetition',
      dedupeKey: `${rec.id}:repetition:sut-tekrar`,
      recordId: rec.id,
      title: 'Tekrar var',
      body: 'süt iki kez yazılmış',
      now: 1400,
    });
    ok(re === null, 'reddedilmiş öneri YENİDEN üretilemez (dayatma yok)');

    // Başka anahtar → yeni öneri serbest
    const s2 = await createSuggestion(d, {
      kind: 'missing_info',
      dedupeKey: `${rec.id}:missing_info:tarih`,
      recordId: rec.id,
      title: 'Tarih yok',
      body: 'ne zaman alınacak?',
      now: 1500,
    });
    ok(!!s2, 'farklı bulgu için yeni öneri açıldı');

    // "Sonra" → süre dolmadan görünmez, dolunca görünür
    await snoozeSuggestion(d, s2!.id, 1600, 1600 + 60_000);
    eq((await listSuggestions(d, { limit: 10, now: 2000 })).length, 0, 'sonra → süre içinde gizli');
    eq((await listSuggestions(d, { limit: 10, now: 1600 + 60_001 })).length, 1, 'sonra → süre dolunca görünür');

    // Konuşmada en fazla BİR öneri seçilir
    const picked = await pickSuggestionForChat(d, 1600 + 60_002);
    ok(!!picked, 'konuşma için bir öneri seçildi');
    eq(picked?.id, s2!.id, 'doğru öneri seçildi');

    d.close();
  }

  /* ------------------------------ L) öneri JSON ayrıştırma --- */
  console.log('\n[parseReviewJson — geçersiz çıktı öneri yazmaz]');
  {
    eq(parseReviewJson('') , null, 'boş → null');
    eq(parseReviewJson('bir şeyler'), null, 'JSON yok → null');
    eq(parseReviewJson('{"suggestions":"x"}'), null, 'suggestions dizi değil → null');
    eq(parseReviewJson('{"suggestions":[]}'), [], 'boş liste kabul');

    const good = parseReviewJson(
      '{"suggestions":[{"kind":"inconsistency","title":"Tarih çelişkisi","body":"bir yerde 3, başka yerde 5"}]}'
    );
    eq(good?.length, 1, 'geçerli bulgu ayrıştırıldı');
    eq(good?.[0].kind, 'inconsistency', 'tür korundu');

    // Bilinmeyen tür atılır
    const badKind = parseReviewJson('{"suggestions":[{"kind":"uydurma","title":"x","body":"y"}]}');
    eq(badKind, [], 'bilinmeyen tür atıldı');

    // Başlık/gövde boş → atılır
    const empty = parseReviewJson('{"suggestions":[{"kind":"repetition","title":"","body":"y"}]}');
    eq(empty, [], 'boş başlık atıldı');
  }

  /* ----------------------------------- M) geri alma hedefi --- */
  console.log('\n[resolveUndoTarget — "geri al" doğru işleme bağlanır]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);

    const none = await resolveUndoTarget(d, 1000);
    eq(none.ok, false, 'iş yokken geri alınamaz');
    ok(!none.ok && none.reason === 'none', 'sebep: none');

    // Bir oluşturma işi tamamla
    const q = await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'Geri', body: '' },
      source: 'manual',
      now: 2000,
    });
    await runAction(ctx, {
      actionId: 'record.create',
      params: { type: 'note', title: 'Geri', body: '' },
      source: 'manual',
      approvedJobId: q.job!.id,
      now: 2100,
    });
    const after = await resolveUndoTarget(d, 3000);
    // record.create params.recordId taşımaz → belirsiz sayılmalı, körlemesine çalışmamalı
    ok(!after.ok, 'oluşturma işleminde geri alma hedefi belirsiz');
    ok(!after.ok && (after.reason === 'ambiguous' || after.reason === 'no_version'), 'belirsizlik açıkça bildirildi');

    // Güncelleme işi: hedef net
    const rec = await createRecord(d, { type: 'note', title: 'Güncelle', body: 'a', now: 4000 });
    const u = await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'b' },
      source: 'manual',
      now: 4100,
    });
    await runAction(ctx, {
      actionId: 'record.applyUpdate',
      params: { recordId: rec.id, expectedVersion: 1, body: 'b' },
      source: 'manual',
      approvedJobId: u.job!.id,
      now: 4200,
    });
    const undo = await resolveUndoTarget(d, 5000);
    ok(undo.ok, 'güncelleme sonrası geri alma hedefi bulundu');
    if (undo.ok) {
      eq(undo.recordId, rec.id, 'doğru kayıt');
      eq(undo.targetVersion, 1, 'önceki sürüm hedefi');
    }

    d.close();
  }

  /* ------------------------------ Notlar: sayfalama ve doğrulanmış devam --- */
  console.log('\n[not sayfalaması ve seçili kayıt referansı]');
  {
    const d = await fresh();
    const ctx = await ctxFor(d);
    for (let i = 1; i <= 12; i++) await createRecord(d, { type: 'note', title: `Market ${i}`, body: `ürün ${i}`, now: i * 100 });
    const first = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'notlar içinde ara: market', propose: () => ({ action: 'record.list', params: { type: 'note', query: 'market', limit: 5 } }),
    });
    const page1 = (first.result?.outcome?.data as any)?.pagination;
    eq(page1, { limit: 5, offset: 0, hasMore: true, nextOffset: 5 }, 'ilk sayfa offset ve sonraki offset verir');
    ok(first.text.includes('Market 12') && first.text.includes('Market 8') && !first.text.includes('Market 7'), 'varsayılan görünür sayfa beş not gösterir');
    let continuationModelCalls = 0;
    const continued = await runAssistantTurn({ db: d, action: ctx, apiReady: true, chat: async () => { continuationModelCalls++; return ''; } }, {
      text: 'sonraki notları göster', history: [{ role: 'user', content: 'notlar içinde ara: market' }, { role: 'assistant', content: first.text }],
    });
    const page2 = (continued.result?.outcome?.data as any)?.pagination;
    eq(page2, { limit: 5, offset: 5, hasMore: true, nextOffset: 10 }, 'devam aynı arama ve sayfa boyutuyla ikinci sayfaya gider');
    ok(continued.text.includes('Market 7') && continued.text.includes('Market 3') && !continued.text.includes('Market 8'), 'devam önceki görünür notları atlamaz');
    eq(continuationModelCalls, 0, 'doğrulanmış sayfa devamı ek model çağrısı yapmaz');
    const explicitLimit = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'notları göster', propose: () => ({ action: 'record.list', params: { type: 'note', limit: 10 } }),
    });
    ok(explicitLimit.text.includes('Market 3') && !explicitLimit.text.includes('Market 2'), 'açık limit 10 tüm görünür notları verir');
    const invalid = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'notları göster', propose: () => ({ action: 'record.list', params: { offset: -1 } }),
    });
    ok(invalid.used && !!invalid.error && !invalid.result, 'negatif offset hiçbir kayıt okumaz');
    const fractional = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'notları göster', propose: () => ({ action: 'record.list', params: { limit: 2.5 } }),
    });
    ok(fractional.used && !!fractional.error && !fractional.result, 'ondalık limit reddedilir');

    const selected = await createRecord(d, { type: 'note', title: 'Hedef not', body: 'İlk satır', now: 1 });
    for (let i = 1; i <= 45; i++) await createRecord(d, { type: 'note', title: `Güncel ${i}`, body: `içerik ${i}`, now: 2000 + i });
    let prompt = '';
    await runAssistantTurn({ db: d, action: ctx, apiReady: true, chat: async (messages) => { prompt = messages[0].content; return ''; } }, { text: 'Hedef not notunu oku' });
    ok(prompt.includes(`ID=${selected.id}`) && prompt.includes('40/58'), 'eski hedef arama eşleşmesiyle 40 notluk indeksin içine alınır');
    const opened = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'Hedef not notunu oku', propose: () => ({ action: 'record.get', params: { recordId: selected.id } }),
    });
    eq(opened.selectedNote, { id: selected.id, title: 'Hedef not', version: 1 }, 'yalnız doğrulanmış record.get seçili referans döndürür');
    const addition = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'şunu ekle: ek veri', selectedNote: opened.selectedNote, requestId: 'selected-add',
      propose: () => ({ action: 'record.create', params: { type: 'note', title: 'ek veri', body: 'ek veri' } }),
    });
    ok(addition.result?.ok && !addition.needsApproval, 'seçili nota açık ekleme doğrudan uygulanır');
    eq((await getRecord(d, selected.id))?.body, 'İlk satır\nek veri', 'seçili notun eski gövdesi korunur');
    eq((await getRecord(d, selected.id))?.version, 2, 'seçili not eklemesi sürüm izli uygulanır');
    const wrong = await runAssistantTurn({ db: d, action: ctx }, {
      text: 'bu notu sil', selectedNote: opened.selectedNote, requestId: 'selected-wrong',
      propose: () => ({ action: 'record.softDelete', params: { recordId: 'invented', expectedVersion: 2 } }),
    });
    ok(wrong.needsInput && !wrong.result, 'seçili nottan farklı model ID’si reddedilir');
    eq((await getRecord(d, selected.id))?.deletedAt, null, 'yanlış hedef hiçbir değişiklik yapmaz');
    d.close();
  }

  /* ------------------------------ N) AI kapsam listesi --- */
  console.log('\n[AI_ACTIONS — kapsam dar ve sabit]');
  {
    // Kapsam listesi SABİT ve dar: her eleman gerçekten bir aksiyon olmalı.
    ok(AI_ACTIONS.length >= 7 && AI_ACTIONS.length <= 14, `kapsam dar (${AI_ACTIONS.length} aksiyon)`);
    for (const id of ['record.list', 'record.get', 'record.create', 'record.applyUpdate', 'record.restore', 'record.softDelete', 'record.restoreDeleted', 'job.status', 'backlog.list', 'backlog.add', 'task.setStatus']) {
      ok(AI_ACTIONS.includes(id as any), `${id} kapsamda`);
    }
    ok(!(AI_ACTIONS as readonly string[]).includes('shell.exec'), 'shell yok');
    ok(!(AI_ACTIONS as readonly string[]).includes('file.write'), 'dosya yazma yok');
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
