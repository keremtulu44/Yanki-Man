/**
 * Yankı Faz 6 - Araştırma Ajanı (web + deep)
 * Akış: web (Exa) arama → deep analiz → kaynaklı yanıt
 * ApiWrapper: web modeli Exa ile arar, deep ile sentezler
 */
import { chatWithYanki } from './apiwrapper';
import { ResearchJob } from './types';

let jobs: ResearchJob[] = [];

export function getResearchJobs():ResearchJob[]{ return [...jobs]; }

export async function createResearchJob(query:string):Promise<ResearchJob>{
  const job:ResearchJob = { id: Date.now().toString(36), query, status:'searching', createdAt: Date.now() };
  jobs = [job, ...jobs];
  runResearch(job);
  return job;
}

async function runResearch(job:ResearchJob){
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
  }catch(e:any){
    job.status='error';
    job.result = `Araştırma hatası: ${e.message}`;
    emit();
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
