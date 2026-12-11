/**
 * Yankı Faz 7 - Gözlemci Ajan
 * "Şunu takip et" → değişiklik olunca müziği kesip bildirir
 */
import { WatchItem, ObservationLog, WatchSource } from './types';
import { getWatchlist, saveWatchItem, updateWatchAfterCheck, saveObservationLog, getWatchItem, getRecentAlerts } from './storage';
import { chatWithYanki } from './apiwrapper';
import * as Notifications from 'expo-notifications';
import { speak } from './tts';
import { loadPrefs } from './settings';
import { sendTelegramMessage, isTelegramConfigured } from './telegram';

export function parseWatchCommand(input:string): Partial<WatchItem>|null{
  const lower=input.toLowerCase();
  const triggers=['takip et','izle','gözlemle','watch','follow'];
  if(!triggers.some(t=>lower.includes(t))) return null;
  let query=input.replace(/takip et|izle|gözlemle|watch|follow|şunu|bunu|onu/gi,'').trim();
  query=query.replace(/^[,\s]+/,'').replace(/[,.\s]+$/,'').trim();
  if(!query) return null;
  let interval=60;
  if(lower.includes('15 dakika')||lower.includes('çeyrek saat')) interval=15;
  else if(lower.includes('30 dakika')) interval=30;
  else if(lower.includes('her saat')||lower.includes('saatlik')) interval=60;
  else if(lower.includes('günlük')||lower.includes('her gün')) interval=1440;
  let source:WatchSource='web';
  if(lower.includes('telegram')) source='telegram';
  else if(lower.includes('bildirim')||lower.includes('whatsapp')||lower.includes('sms')) source='notification';
  return { query, source, intervalMinutes:interval, enabled:true, alertThreshold:'değişirse' };
}

export async function createWatchItem(query:string, source:WatchSource='web', intervalMinutes=60):Promise<WatchItem>{
  const item:WatchItem={
    id: Date.now().toString(36)+Math.random().toString(36).slice(2,4),
    query: query.trim(),
    source,
    intervalMinutes,
    lastCheck:null,
    lastValue:null,
    lastChange:null,
    enabled:true,
    alertThreshold:'değişirse',
    createdAt: Date.now(),
    checkCount:0,
    changeCount:0,
  };
  await saveWatchItem(item);
  return item;
}

async function fetchCurrentValue(item:WatchItem):Promise<string>{
  try{
    const prompt=`Şu konunun GÜNCEL durumunu tek paragrafta, kısa ve net ver. Değer/özet odaklı:\n"${item.query}"\nSadece güncel bilgiyi yaz, giriş yapma.`;
    const res=await chatWithYanki([{role:'user', content:prompt}], {model:'web', max_tokens:400, tag:'observer-check'});
    return res.trim().slice(0,600);
  }catch(e:any){
    return `kontrol hatası: ${e.message}`;
  }
}

/**
 * Kota dostu değişim algılama:
 * 1) Aynı metin → değişim yok (0 istek)
 * 2) Anlamlı ölçüde farklı (Jaccard benzerliği düşük) → değişti (0 istek)
 * 3) Sadece sınırda benzer metinlerde LLM'e sor (1 istek) — eskiden her kontrolde 2 istek gidiyordu.
 */
async function didMeaningfullyChange(oldVal:string|null, newVal:string):Promise<{changed:boolean; summary:string}>{
  if(!oldVal) return {changed:true, summary:'İlk ölçüm'};
  if(oldVal.trim()===newVal.trim()) return {changed:false, summary:'Değişim yok'};

  const sim = similarity(oldVal, newVal);
  if (sim < 0.72) return {changed:true, summary:'Belirgin değişim'};
  if (sim > 0.96) return {changed:false, summary:'Önemsiz fark'};

  try{
    const prompt=`Eski: "${oldVal.slice(0,240)}"\nYeni: "${newVal.slice(0,240)}"\nBu iki değer arasında kullanıcı için ANLAMLI bir değişiklik var mı? Sadece "EVET: kısa özet" veya "HAYIR" yaz.`;
    const ans=await chatWithYanki([{role:'user', content:prompt}], {model:'fast', max_tokens:80, temperature:0.2, tag:'observer-change'});
    if(ans.toLowerCase().startsWith('evet')) return {changed:true, summary:ans.replace(/^evet[:\- ]*/i,'').trim().slice(0,120) || 'Değişim algılandı'};
    return {changed:false, summary:'Anlamsız fark'};
  }catch{
    return {changed:true, summary:'Değişim (yerel karşılaştırma)'};
  }
}

/** Basit kelime kümesi benzerliği (0-1) */
function similarity(a:string, b:string):number{
  const norm=(t:string)=>t.toLocaleLowerCase('tr-TR').replace(/[^\p{L}\p{N}\s]/gu,' ').split(/\s+/).filter(w=>w.length>2);
  const A=new Set(norm(a)); const B=new Set(norm(b));
  if(A.size===0||B.size===0) return 0;
  let inter=0; A.forEach(w=>{ if(B.has(w)) inter++; });
  return inter / Math.min(A.size, B.size);
}

export async function checkWatchItem(item:WatchItem):Promise<ObservationLog>{
  const newValue=await fetchCurrentValue(item);
  const {changed, summary}=await didMeaningfullyChange(item.lastValue, newValue);
  const log:ObservationLog={
    id: Date.now().toString(36)+Math.random().toString(36).slice(2,4),
    watchId:item.id,
    watchQuery:item.query,
    oldValue:item.lastValue,
    newValue,
    changed,
    summary: changed ? `🔔 ${item.query}: ${summary}` : `✓ ${item.query}: ${summary}`,
    timestamp: Date.now(),
  };
  await saveObservationLog(log);
  await updateWatchAfterCheck(item.id, newValue, changed);

  if(changed){
    try{
      await Notifications.scheduleNotificationAsync({
        content:{ title:`👁️ ${item.query}`, body: summary, sound:'default', data:{watchId:item.id}, channelId:'yanki-alerts' } as any,
        trigger: null as any,
      });
    }catch{}
    try{
      const prefs = await loadPrefs();
      if (prefs.tts) await speak(`${item.query} takipte değişiklik: ${summary}`, { language: 'tr-TR', rate: prefs.rate, pitch: prefs.pitch, preferVoiceId: prefs.naturalVoice ? null : prefs.voiceId, useAzure: prefs.naturalVoice });
    }catch{}
    try{
      if(await isTelegramConfigured()) await sendTelegramMessage(`👁️ Gözlemci: *${item.query}*\n${summary}\n\nYeni: ${newValue.slice(0,300)}`);
    }catch{}
  }
  return log;
}

/**
 * Yeniden giriş kilidi.
 *
 * RİSK: 45 sn'lik ilk tarama ile aralık taraması (veya yeniden başlatma
 * sonrası iki tarama) ÇAKIŞIRSA aynı izleme öğesi iki kez yoklanır, çift
 * bildirim gider ve `lastCheck` yarışla bozulur. Kilit çakışmayı engeller;
 * çakışan çağrı BOŞ liste döner (çağıran hata görmez, iş kaybolmaz —
 * çünkü tarama zaten çalışıyor).
 */
let running=false;

export async function runAllChecks():Promise<ObservationLog[]>{
  if(running) return [];
  running=true;
  try {
  const watches=await getWatchlist(true);
  const now=Date.now();
  const due=watches.filter(w=>{
    if(!w.lastCheck) return true;
    return now - w.lastCheck >= w.intervalMinutes*60*1000;
  });
  const results:ObservationLog[]=[];
  for(const w of due){
    try{
      const log=await checkWatchItem(w);
      results.push(log);
      await new Promise(r=>setTimeout(r,1000));
    }catch(e){ console.warn('checkWatch error',w.query,e); }
  }
  return results;
  } finally { running=false; }
}

export async function getObserverStats():Promise<{total:number; active:number; alerts:number; lastCheck:number|null}>{
  const all=await getWatchlist(false);
  const active=all.filter(w=>w.enabled);
  const alerts=await getRecentAlerts(100);
  const lastCheck=Math.max(0, ...all.map(w=>w.lastCheck||0));
  return {total:all.length, active:active.length, alerts:alerts.length, lastCheck: lastCheck||null};
}

let bgTimer:any=null;

/**
 * Otomatik tarama.
 * ÖNEMLİ: Dokümandaki 266 istek/gün varsayımına göre 5 dakikalık tarama kotayı bitiriyordu
 * (günde 288 tarama × 2 istek). Artık taban 30 dakika ve ilk tarama 45 sn sonra.
 */
export const MIN_OBSERVER_MINUTES = 30;
/**
 * İlk taramanın gecikmeli zamanlayıcısı.
 *
 * HATA DÜZELTMESİ: bu zamanlayıcı tutulmuyordu, yani `stopObserverPolling()`
 * onu İPTAL EDEMİYORDU. `startObserverPolling` her çağrıldığında (çevrimdışı
 * → çevrimiçi geçişi, tarama aralığı değişimi) yeni bir 45 sn'lik tarama
 * birikir; hepsi çalışır ve fazladan API kotası harcardı. Artık tutuluyor ve
 * hem yeniden başlatmada hem durdurmada temizleniyor.
 */
let bgKickoffTimer:any=null;
function clearKickoff(){ if(bgKickoffTimer){ clearTimeout(bgKickoffTimer); bgKickoffTimer=null; } }

export function startObserverPolling(minutes = 30){
  const safe = Math.max(MIN_OBSERVER_MINUTES, Number(minutes) || MIN_OBSERVER_MINUTES);
  if(bgTimer) clearInterval(bgTimer);
  clearKickoff();
  bgTimer=setInterval(()=>{ runAllChecks().catch(()=>{}); }, safe*60*1000);
  bgKickoffTimer=setTimeout(()=>{ bgKickoffTimer=null; runAllChecks().catch(()=>{}); }, 45000);
}
export function stopObserverPolling(){
  clearKickoff();
  if(bgTimer){ clearInterval(bgTimer); bgTimer=null; }
}
