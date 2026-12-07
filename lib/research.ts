/**
 * Yankı — araştırma
 *
 * Akış: web araması → deep sentez → kaynaklı yanıt.
 *
 * KALICILIK (bu pakette eklendi):
 *   Araştırma sonucu `jobs` tablosuna YANSITILIR — ayrı bir iş sistemi
 *   kurulmaz. Süreç öldüğünde RAM'deki liste boşalır, ama `jobs` kaydı
 *   kalır ve `reconcileInterruptedJobs` onu `uncertain` yapar; böylece
 *   "kaybolmuş araştırma" yerine "sonucu doğrulanamadı" görünür.
 *
 *   RAM'deki `jobs` dizisi UI'ya hızlı erişim için kalır (canlı durum);
 *   doğruluk kaynağı veritabanıdır.
 */
import { chatWithYanki } from './apiwrapper';
import { ResearchJob } from './types';
import { getDriver } from './storage';
import { createJob, transitionJob } from './jobs';
import type { SqlDriver } from './db/driver';

let jobs: ResearchJob[] = [];

export function getResearchJobs():ResearchJob[]{ return [...jobs]; }

/**
 * Araştırma başlatır.
 *
 * Ayrıca `jobs` tablosuna `research.query` türünde kalıcı bir kayıt açar.
 * Böylece uygulama kapanırsa araştırma "kaybolmaz"; açılışta `uncertain`
 * olarak görünür ve kullanıcı isterse yeniden başlatır. İkinci bir iş
 * sistemi DEĞİL — mevcut `jobs` altyapısı.
 */
export async function createResearchJob(query:string):Promise<ResearchJob>{
  const now = Date.now();
  const job:ResearchJob = { id: now.toString(36), query, status:'searching', createdAt: now };
  jobs = [job, ...jobs];

  // Kalıcı iz — başarısız olsa bile araştırma RAM'de çalışmaya devam eder.
  let db: SqlDriver | null = null;
  try {
    db = await getDriver();
    if (db) {
      const pj = await createJob(db, {
        kind: 'research.query',
        source: 'manual',
        approval: 'none',
        params: { query },
        preview: query.slice(0, 120),
        now,
      });
      // draft → running
      await transitionJob(db, pj.id, 'running', { bumpAttempts: true }, now);
      (job as any).persistentId = pj.id;
    }
  } catch {
    // Kalıcılık kurulamazsa araştırma yine çalışır; sessizce devam.
    db = null;
  }

  runResearch(job, db, (job as any).persistentId);
  return job;
}

async function runResearch(job:ResearchJob, db: SqlDriver | null = null, persistentId?: string){
  const start = Date.now();
  try{
    // Adım 1: Web araması (model: web → Exa)
    job.status='searching';
    emit();
    let webResults = '';
    try{
      webResults = await chatWithYanki([{role:'user', content:`Web'de ara ve bulduklarını kaynak linkleriyle listele: ${job.query}`}], { model:'web', max_tokens:2000 });
    }catch(e:any){
      webResults = `Web araması hatası: ${e.message} — yine de derin analizle devam ediyorum.\nVarsayım: ${job.query} hakkında genel bilgi.`;
    }
    job.webResults = webResults;
    job.status='analyzing';
    emit();

    // Kaynakları çıkar (link benzeri)
    const sources = extractSources(webResults);
    job.sources = sources;

    // Adım 2: Deep analiz (model: deep)
    let analysis = '';
    try{
      analysis = await chatWithYanki([
        {role:'system', content:'Sen derin araştırma asistanısın. Verilen web sonuçlarını kullan, çelişkileri belirt, TR, net, kaynaklı, eyleme geçirilebilir öneri ver. Başlıklar ve maddeler kullan.'},
        {role:'user', content:`SORU: ${job.query}\n\nWEB SONUÇLARI:\n${webResults}\n\nBunları sentezle, özet + detay + kaynaklar ver.`}
      ], { model:'deep', max_tokens:2500, temperature:0.5 });
    }catch(e:any){
      analysis = webResults + `\n\n[Deep analiz yapılamadı: ${e.message}]`;
    }

    job.result = analysis;
    job.status='done';
    job.durationMs = Date.now() - start;
    emit();
    await finishPersistent(db, persistentId, true, analysis.slice(0, 4000));
  }catch(e:any){
    job.status='error';
    job.result = `Araştırma hatası: ${e.message}`;
    emit();
    await finishPersistent(db, persistentId, false, String(e?.message || e).slice(0, 500));
  }
}

/** Kalıcı iş kaydını kapatır: running → verifying → done|failed. */
async function finishPersistent(
  db: SqlDriver | null,
  persistentId: string | undefined,
  ok: boolean,
  detail: string
) {
  if (!db || !persistentId) return;
  const now = Date.now();
  try {
    await transitionJob(db, persistentId, 'verifying', {}, now);
    await transitionJob(
      db,
      persistentId,
      ok ? 'done' : 'failed',
      ok ? { result: detail } : { error: detail },
      now
    );
  } catch {
    // Durum geçişi başarısızsa (ör. iş zaten kapanmış) sessizce geç.
  }
}

function extractSources(text:string):string[]{
  const urlRegex = /https?:\/\/[^\s]+/g;
  const urls = text.match(urlRegex) || [];
  // benzersiz, max 6
  return Array.from(new Set(urls)).slice(0,6);
}

let listeners:Set<(jobs:ResearchJob[])=>void>=new Set();
function emit(){ listeners.forEach(cb=>cb([...jobs])); }
export function subscribeResearch(cb:(jobs:ResearchJob[])=>void){
  listeners.add(cb);
  cb([...jobs]);
  return ()=>listeners.delete(cb);
}
export function deleteResearchJob(id:string){ jobs = jobs.filter(j=>j.id!==id); emit(); }
export function clearResearchJobs(){ jobs = []; emit(); }
