/**
 * Yankı Faz 7 - Gözlemci Ajan
 * "Şunu takip et" → değişiklik olunca müziği kesip bildirir
 */
import { WatchItem, ObservationLog, WatchSource } from './types';
import { getWatchlist, saveWatchItem, updateWatchAfterCheck, saveObservationLog, getWatchItem, getRecentAlerts } from './storage';
import { chatWithYanki } from './apiwrapper';
import * as Notifications from 'expo-notifications';
import { speak } from './tts';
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
    const res=await chatWithYanki([{role:'user', content:prompt}], {model:'web', max_tokens:400});
    return res.trim().slice(0,600);
  }catch(e:any){
    return `kontrol hatası: ${e.message}`;
  }
}

async function didMeaningfullyChange(oldVal:string|null, newVal:string):Promise<{changed:boolean; summary:string}>{
  if(!oldVal) return {changed:true, summary:'İlk ölçüm'};
  if(oldVal.trim()===newVal.trim()) return {changed:false, summary:'Değişim yok'};
  try{
    const prompt=`Eski: "${oldVal.slice(0,300)}"\nYeni: "${newVal.slice(0,300)}"\nBu iki değer arasında ANLAMLI bir değişiklik var mı? Sadece "EVET: kısa özet" veya "HAYIR" yaz.`;
    const ans=await chatWithYanki([{role:'user', content:prompt}], {model:'fast', max_tokens:120, temperature:0.2});
    if(ans.toLowerCase().startsWith('evet')) return {changed:true, summary:ans.replace(/^evet[:\- ]*/i,'').trim().slice(0,120) || 'Değişim algılandı'};
    return {changed:false, summary:'Anlamsız fark'};
  }catch{
    return {changed: oldVal!==newVal, summary: oldVal!==newVal ? 'Değişim (LLM hatası fallback)' : 'Aynı'};
  }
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
        content:{ title:`👁️ ${item.query}`, body: summary, sound:'default', data:{watchId:item.id} },
        trigger: null as any,
      });
    }catch{}
    try{ await speak(`${item.query} takipte değişiklik: ${summary}`, {language:'tr-TR', rate:1.1}); }catch{}
    try{
      if(await isTelegramConfigured()) await sendTelegramMessage(`👁️ Gözlemci: *${item.query}*\n${summary}\n\nYeni: ${newValue.slice(0,300)}`);
    }catch{}
  }
  return log;
}

export async function runAllChecks():Promise<ObservationLog[]>{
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
}

export async function getObserverStats():Promise<{total:number; active:number; alerts:number; lastCheck:number|null}>{
  const all=await getWatchlist(false);
  const active=all.filter(w=>w.enabled);
  const alerts=await getRecentAlerts(100);
  const lastCheck=Math.max(0, ...all.map(w=>w.lastCheck||0));
  return {total:all.length, active:active.length, alerts:alerts.length, lastCheck: lastCheck||null};
}

let bgTimer:any=null;
export function startObserverPolling(intervalMs= 5*60*1000){
  if(bgTimer) clearInterval(bgTimer);
  bgTimer=setInterval(()=>{ runAllChecks().catch(()=>{}); }, intervalMs);
  setTimeout(()=>runAllChecks().catch(()=>{}), 10000);
}
export function stopObserverPolling(){ if(bgTimer){ clearInterval(bgTimer); bgTimer=null; } }
