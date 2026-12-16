/**
 * Yankı - Yerel Veri (SQLite)
 * Faz 2-7: tüm tablolar
 */
import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { Message, Reminder, WatchItem, Routine, ObservationLog } from './types';
import { createExpoDriver } from './db/expo-driver';
import { migrate, schemaCompatible, ensureSchema } from './db/migrate';
import { createReadOnlyDatabaseFacade, createReadOnlyDriver } from './db/read-only';
import type { SqlDriver } from './db/driver';

/**
 * GÜVENLİK: SecureStore'a yazılır, SQLite'a YEDEK YAZILMAZ.
 *
 * Önceki sürümde `saveSecure` başarısız olunca değer SQLite'taki düz metin
 * `kv` tablosuna yazılıyordu. Telegram bot token'ı ve API anahtarı gibi
 * sırlar için bu kabul edilemez: SQLite dosyası şifresizdir, yedekleme ve
 * `adb backup` ile okunabilir. Artık başarısızlık sessizce yutulmuyor,
 * `false` dönüyor; çağıran karar verir.
 */
export async function saveSecure(key:string,value:string):Promise<boolean>{
  try{ await SecureStore.setItemAsync(key,value); return true; }catch{ return false; }
}
export async function getSecure(key:string){ try{ return await SecureStore.getItemAsync(key);}catch{return null;} }
export async function deleteSecure(key:string){ try{ await SecureStore.deleteItemAsync(key);}catch{} }

let initialization:Promise<SQLite.SQLiteDatabase|null>|null=null;
let readOnlyDb:SQLite.SQLiteDatabase|null=null;
let driver:SqlDriver|null=null;
let readOnlyDriver:SqlDriver|null=null;
export type DbStatus='initializing'|'ready'|'incompatible'|'error';
/** Migrasyon durumu — ekranda açık uyarı ve teşhis için. Başlangıçta fail-closed. */
export const dbState:{ status:DbStatus; version:number; compatible:boolean; reason?:string }={
  status:'initializing', version:0, compatible:false,
};

const LEGACY_SCHEMA=`
  CREATE TABLE IF NOT EXISTS chats (id TEXT PRIMARY KEY NOT NULL, role TEXT NOT NULL, content TEXT NOT NULL, model TEXT, createdAt INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_chats_createdAt ON chats(createdAt);
  CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, dueAt INTEGER NOT NULL, done INTEGER DEFAULT 0, createdAt INTEGER NOT NULL, notificationId TEXT);
  CREATE INDEX IF NOT EXISTS idx_reminders_dueAt ON reminders(dueAt);
  CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY NOT NULL, text TEXT NOT NULL, sourceChatIds TEXT, createdAt INTEGER NOT NULL);
  CREATE INDEX IF NOT EXISTS idx_memories_createdAt ON memories(createdAt);
  CREATE TABLE IF NOT EXISTS summaries (id TEXT PRIMARY KEY NOT NULL, periodStart INTEGER NOT NULL, periodEnd INTEGER NOT NULL, summary TEXT NOT NULL, messageCount INTEGER, createdAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS telegram_queue (id TEXT PRIMARY KEY NOT NULL, chatId TEXT NOT NULL, text TEXT NOT NULL, direction TEXT NOT NULL, status TEXT NOT NULL, createdAt INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS watchlist (
    id TEXT PRIMARY KEY NOT NULL, query TEXT NOT NULL, source TEXT NOT NULL,
    intervalMinutes INTEGER NOT NULL, lastCheck INTEGER, lastValue TEXT, lastChange INTEGER,
    enabled INTEGER DEFAULT 1, alertThreshold TEXT, createdAt INTEGER NOT NULL,
    checkCount INTEGER DEFAULT 0, changeCount INTEGER DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_watch_enabled ON watchlist(enabled);
  CREATE TABLE IF NOT EXISTS routines (
    id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, description TEXT, icon TEXT,
    triggerType TEXT NOT NULL, triggerTime TEXT, triggerInterval INTEGER, triggerEvent TEXT,
    triggerWatchId TEXT, actions TEXT NOT NULL, enabled INTEGER DEFAULT 1,
    lastRun INTEGER, nextRun INTEGER, runCount INTEGER DEFAULT 0, createdAt INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_routines_enabled ON routines(enabled);
  CREATE TABLE IF NOT EXISTS observation_logs (
    id TEXT PRIMARY KEY NOT NULL, watchId TEXT NOT NULL, watchQuery TEXT NOT NULL,
    oldValue TEXT, newValue TEXT NOT NULL, changed INTEGER NOT NULL,
    summary TEXT NOT NULL, timestamp INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_logs_watchId ON observation_logs(watchId);
  CREATE INDEX IF NOT EXISTS idx_logs_timestamp ON observation_logs(timestamp);
  CREATE TABLE IF NOT EXISTS usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT, model TEXT NOT NULL, tag TEXT,
    ms INTEGER, tokensIn INTEGER, tokensOut INTEGER, ok INTEGER, streamed INTEGER,
    at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_usage_at ON usage(at);
`;

function readOnlyReason(){
  return dbState.reason || 'Veritabanı salt okunur durumda; yazma işlemi engellendi.';
}

function userVersionFrom(row:{ user_version?:unknown }|null):number{
  const value=Number(row?.user_version);
  if(!Number.isSafeInteger(value)||value<0) throw new Error('SQLite user_version okunamadı');
  return value;
}

async function initializeDB():Promise<SQLite.SQLiteDatabase|null>{
  dbState.status='initializing';
  dbState.compatible=false;
  dbState.reason=undefined;
  let opened:SQLite.SQLiteDatabase|null=null;
  let queryOnlyEnabled=false;
  try{
    opened=await SQLite.openDatabaseAsync('yanki.db');

    // Deny writes first. The schema version is read while the connection is
    // already read-only, before legacy CREATE INDEX statements or migrations.
    await opened.execAsync('PRAGMA query_only = ON');
    queryOnlyEnabled=true;
    const currentVersion=userVersionFrom(await opened.getFirstAsync<{ user_version:number }>('PRAGMA user_version'));
    dbState.version=currentVersion;
    const currentCompatibility=schemaCompatible(currentVersion);
    if(!currentCompatibility.ok){
      driver=createExpoDriver(opened);
      dbState.status='incompatible';
      dbState.compatible=false;
      dbState.reason=currentCompatibility.reason;
      console.warn('[db]',currentCompatibility.reason);
      return opened;
    }

    // Only a version we understand is allowed to become writable for the
    // bounded legacy setup and versioned migrations.
    await opened.execAsync('PRAGMA query_only = OFF');
    await opened.execAsync(LEGACY_SCHEMA);
    const writableDriver=createExpoDriver(opened);
    const result=await migrate(writableDriver,(v)=>console.log(`[db] migrasyon v${v} uygulandı`));
    // user_version güncel olsa bile eksik tablo/kolon varsa tamamla (eski kurulum onarımı).
    const repaired=await ensureSchema(writableDriver);
    if(repaired.length) console.warn('[db] ONARIM: eksik tablo/kolonlar tamamlandı →',repaired.join(', '));
    const migratedVersion=userVersionFrom(await opened.getFirstAsync<{ user_version:number }>('PRAGMA user_version'));
    const migratedCompatibility=schemaCompatible(migratedVersion);
    dbState.version=migratedVersion;
    if(!migratedCompatibility.ok){
      await opened.execAsync('PRAGMA query_only = ON');
      driver=writableDriver;
      dbState.status='incompatible';
      dbState.compatible=false;
      dbState.reason=migratedCompatibility.reason;
      console.warn('[db]',migratedCompatibility.reason);
      return opened;
    }
    if(migratedVersion!==result.to) throw new Error(`Migrasyon sürümü beklenmiyor (${result.to} → ${migratedVersion})`);

    driver=writableDriver;
    readOnlyDb=null;
    readOnlyDriver=null;
    dbState.status='ready';
    dbState.compatible=true;
    dbState.reason=undefined;
    return opened;
  }catch(e){
    // A failed/partial init must never leave the handle available for writes.
    if(opened&&queryOnlyEnabled){
      try{
        await opened.execAsync('PRAGMA query_only = ON');
      }catch{
        try{ await opened.closeAsync(); }catch{}
        opened=null;
      }
    }else if(opened){
      try{ await opened.closeAsync(); }catch{}
      opened=null;
    }
    driver=opened?createExpoDriver(opened):null;
    readOnlyDb=null;
    readOnlyDriver=null;
    dbState.status='error';
    dbState.compatible=false;
    const detail=e instanceof Error?e.message:String(e||'bilinmeyen hata');
    dbState.reason=`Yerel veritabanı başlatılamadı (${detail.slice(0,160)}). Yazma işlemleri kapalı.`;
    console.warn('SQLite init failed',e);
    return opened;
  }
}

/**
 * Ham Expo SQLite bağlantısını dışarı vermez. Daha yeni şemada her eski
 * çağıran için proxy ile yazma API'leri kapatılır; SQLite `query_only` de
 * doğrudan SQL/prepared statement yollarını engeller.
 */
export async function getDB():Promise<SQLite.SQLiteDatabase|null>{
  if(!initialization) initialization=initializeDB();
  const opened=await initialization;
  if(!opened) return null;
  if(dbState.compatible) return opened;
  if(!readOnlyDb) readOnlyDb=createReadOnlyDatabaseFacade(opened,readOnlyReason);
  return readOnlyDb;
}

/** Migrasyon sonrası yazma sürücüsü — uyumsuzsa erişim yok. */
export async function getDriver():Promise<SqlDriver|null>{
  await getDB();
  if(!dbState.compatible) return null;
  return driver;
}

/** Uyumsuz şemada yalnız SELECT yolları açık; bütün yazma metotları reddedilir. */
export async function getDriverReadOnly():Promise<SqlDriver|null>{
  await getDB();
  if(!driver) return null;
  if(dbState.compatible) return driver;
  if(!readOnlyDriver) readOnlyDriver=createReadOnlyDriver(driver,readOnlyReason);
  return readOnlyDriver;
}

// --- Chats ---
export interface ChatRecord { id:string; role:'user'|'assistant'; content:string; model?:string; createdAt:number; }
export async function saveChatMessage(msg:ChatRecord){ const d=await getDB(); if(!d) return; try{ await d.runAsync('INSERT OR REPLACE INTO chats (id, role, content, model, createdAt) VALUES (?,?,?,?,?)',[msg.id,msg.role,msg.content,msg.model||null,msg.createdAt]); }catch(e){ console.warn('[DBERR] saveChatMessage:', e instanceof Error?e.message:e); } }
/**
 * En son N mesaj (eskiden yeniye).
 * ÖNEMLİ: eski sürüm ORDER BY createdAt ASC LIMIT n kullanıyordu; 200 mesajdan sonra
 * yeni mesajlar hiç görünmüyordu ("sohbet dondu" hatası). Artık DESC ile en yeniler alınır.
 */
export async function getChatHistory(limit=200):Promise<ChatRecord[]>{
  const d=await getDB(); if(!d) return [];
  try{
    const rows = await d.getAllAsync<ChatRecord>('SELECT * FROM chats ORDER BY createdAt DESC LIMIT ?',[limit]);
    return rows.reverse();
  }catch{return [];}
}
export async function searchChatHistory(q:string,limit=50):Promise<ChatRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<ChatRecord>('SELECT * FROM chats WHERE content LIKE ? ORDER BY createdAt DESC LIMIT ?',[`%${q}%`,limit]); }catch{return [];} }
export async function deleteChatMessage(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM chats WHERE id=?',[id]); }catch{} }
export async function clearHistory(){ const d=await getDB(); if(!d) return; try{ await d.execAsync('DELETE FROM chats'); }catch{} }
export async function getChatCount():Promise<number>{ const d=await getDB(); if(!d) return 0; try{ const r=await d.getFirstAsync<{c:number}>('SELECT COUNT(*) as c FROM chats'); return r?.c??0;}catch{return 0;} }
export async function getRecentChats(limit=20):Promise<ChatRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<ChatRecord>('SELECT * FROM chats ORDER BY createdAt DESC LIMIT ?',[limit]); }catch{return [];} }
export async function getChatsByTimeRange(s:number,e:number):Promise<ChatRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<ChatRecord>('SELECT * FROM chats WHERE createdAt BETWEEN ? AND ? ORDER BY createdAt ASC',[s,e]); }catch{return [];} }

// --- Reminders ---
/** Reminder writes are safety-relevant: never report success after a swallowed DB failure. */
export async function saveReminder(r: Reminder): Promise<void> {
  const d = await getDB();
  if (!d) throw new Error('Yerel veritabanı açılamadı; hatırlatıcı kaydedilmedi.');
  await d.runAsync(
    'INSERT OR REPLACE INTO reminders (id, text, dueAt, done, createdAt, notificationId, timezone, deliveryMode) VALUES (?,?,?,?,?,?,?,?)',
    [r.id, r.text, r.dueAt, r.done ? 1 : 0, r.createdAt, r.notificationId || null, r.timezone || null, r.deliveryMode || null],
  );
}
export async function getReminders(filter:'all'|'pending'|'done'='all', strict=false):Promise<Reminder[]>{
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return []; }
  try{ let rows:any[]; if(filter==='pending') rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=0 ORDER BY dueAt ASC'); else if(filter==='done') rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=1 ORDER BY dueAt DESC'); else rows=await d.getAllAsync<any>('SELECT * FROM reminders ORDER BY dueAt ASC'); return rows.map(r=>({id:r.id,text:r.text,dueAt:r.dueAt,done:!!r.done,createdAt:r.createdAt,notificationId:r.notificationId||undefined,timezone:r.timezone||undefined,deliveryMode:r.deliveryMode||undefined})); }catch(error){if(strict) throw error; return [];}
}
export async function updateReminderDueAt(id: string, dueAt: number): Promise<void> {
  const d = await getDB();
  if (!d) throw new Error('Yerel veritabanı açılamadı; erteleme kaydedilmedi.');
  await d.runAsync('UPDATE reminders SET dueAt=?, notificationId=NULL WHERE id=? AND done=0', [dueAt, id]);
}
export async function getPendingReminders(strict=false):Promise<Reminder[]>{ return getReminders('pending', strict); }
export async function updateReminderDone(id: string, done: boolean): Promise<void> {
  const d = await getDB();
  if (!d) throw new Error('Yerel veritabanı açılamadı; hatırlatıcı durumu kaydedilmedi.');
  await d.runAsync('UPDATE reminders SET done=? WHERE id=?', [done ? 1 : 0, id]);
}
export async function deleteReminder(id: string): Promise<void> {
  const d = await getDB();
  if (!d) throw new Error('Yerel veritabanı açılamadı; hatırlatıcı silinemedi.');
  await d.runAsync('DELETE FROM reminders WHERE id=?', [id]);
}
export async function getOverdueReminders():Promise<Reminder[]>{ const d=await getDB(); if(!d) return []; try{ const rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=0 AND dueAt <= ?',[Date.now()]); return rows.map(r=>({...r,done:!!r.done,notificationId:r.notificationId||undefined,timezone:r.timezone||undefined,deliveryMode:r.deliveryMode||undefined})); }catch{return [];} }
export async function clearDoneReminders(){ const d=await getDB(); if(!d) return; try{ await d.execAsync('DELETE FROM reminders WHERE done=1'); }catch{} }

// --- Faz 3 ---
export interface MemoryRecord { id:string; text:string; sourceChatIds?:string; createdAt:number; }
export async function saveMemory(text:string, sourceChatIds:string[]=[]):Promise<MemoryRecord>{ const d=await getDB(); if(!d) throw new Error('DB yok'); const rec:MemoryRecord={id:Date.now().toString(36)+Math.random().toString(36).slice(2,5), text, sourceChatIds:sourceChatIds.join(','), createdAt:Date.now()}; await d.runAsync('INSERT INTO memories (id, text, sourceChatIds, createdAt) VALUES (?,?,?,?)',[rec.id,rec.text,rec.sourceChatIds||'',rec.createdAt]); return rec; }
export async function getMemories(limit=50, strict=false):Promise<MemoryRecord[]>{ const d=await getDB(); if(!d){ if(strict) throw new Error('Veritabanı açılamadı'); return []; } try{ return await d.getAllAsync<MemoryRecord>('SELECT * FROM memories ORDER BY createdAt DESC LIMIT ?',[limit]); }catch(error){if(strict) throw error; return [];} }
export async function searchMemories(q:string,limit=20):Promise<MemoryRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<MemoryRecord>('SELECT * FROM memories WHERE text LIKE ? ORDER BY createdAt DESC LIMIT ?',[`%${q}%`,limit]); }catch{return [];} }
export async function deleteMemory(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM memories WHERE id=?',[id]); }catch{} }
export interface SummaryRecord { id:string; periodStart:number; periodEnd:number; summary:string; messageCount:number; createdAt:number; }
export async function saveSummary(rec:SummaryRecord){ const d=await getDB(); if(!d) return; try{ await d.runAsync('INSERT OR REPLACE INTO summaries (id, periodStart, periodEnd, summary, messageCount, createdAt) VALUES (?,?,?,?,?,?)',[rec.id,rec.periodStart,rec.periodEnd,rec.summary,rec.messageCount,rec.createdAt]); }catch{} }
export async function getSummaries(limit=10):Promise<SummaryRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<SummaryRecord>('SELECT * FROM summaries ORDER BY periodEnd DESC LIMIT ?',[limit]); }catch{return [];} }
export async function getLatestSummary():Promise<SummaryRecord|null>{ const d=await getDB(); if(!d) return null; try{ return await d.getFirstAsync<SummaryRecord>('SELECT * FROM summaries ORDER BY periodEnd DESC LIMIT 1')||null; }catch{return null;} }
export async function getTelegramQueue():Promise<any[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<any>('SELECT * FROM telegram_queue ORDER BY createdAt DESC LIMIT 50'); }catch{return [];} }

// --- Faz 7: Watchlist ---
export async function saveWatchItem(item:WatchItem, strict=false){
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return; }
  try{
    await d.runAsync('INSERT OR REPLACE INTO watchlist (id, query, source, intervalMinutes, lastCheck, lastValue, lastChange, enabled, alertThreshold, createdAt, checkCount, changeCount, thresholdValue, thresholdUnit, thresholdDirection, baselineValue, baselineUnit, lastNotifiedValue, lastSpokenValue, lastSpokenAt) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [item.id, item.query, item.source, item.intervalMinutes, item.lastCheck, item.lastValue, item.lastChange, item.enabled?1:0, item.alertThreshold, item.createdAt, item.checkCount, item.changeCount, item.threshold?.value ?? null, item.threshold?.unit ?? null, item.threshold?.direction ?? 'both', item.threshold?.baselineValue ?? null, item.threshold?.baselineUnit ?? null, item.threshold?.lastNotifiedValue ?? null, item.threshold?.lastSpokenValue ?? null, item.threshold?.lastSpokenAt ?? null]);
  }catch(e){ console.warn('saveWatchItem',e); if(strict) throw e; }
}
function watchItemFromRow(r: any): WatchItem {
  const threshold = r.thresholdValue != null && Number.isFinite(Number(r.thresholdValue)) && Number(r.thresholdValue) > 0 && ['%', '°C'].includes(r.thresholdUnit)
    ? {
        value: Number(r.thresholdValue),
        unit: r.thresholdUnit as '%' | '°C',
        direction: 'both' as const,
        baselineValue: r.baselineValue != null && Number.isFinite(Number(r.baselineValue)) ? Number(r.baselineValue) : null,
        baselineUnit: typeof r.baselineUnit === 'string' ? r.baselineUnit : null,
        lastNotifiedValue: r.lastNotifiedValue != null && Number.isFinite(Number(r.lastNotifiedValue)) ? Number(r.lastNotifiedValue) : null,
        lastSpokenValue: r.lastSpokenValue != null && Number.isFinite(Number(r.lastSpokenValue)) ? Number(r.lastSpokenValue) : null,
        lastSpokenAt: r.lastSpokenAt != null && Number.isFinite(Number(r.lastSpokenAt)) ? Number(r.lastSpokenAt) : null,
      }
    : undefined;
  return {
    id:r.id, query:r.query, source:r.source, intervalMinutes:r.intervalMinutes,
    lastCheck:r.lastCheck, lastValue:r.lastValue, lastChange:r.lastChange,
    enabled:!!r.enabled, alertThreshold:r.alertThreshold || 'değişirse',
    ...(threshold ? { threshold } : {}),
    createdAt:r.createdAt, checkCount:r.checkCount||0, changeCount:r.changeCount||0,
  };
}

export async function getWatchlist(enabledOnly=false, strict=false):Promise<WatchItem[]>{
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return []; }
  try{
    const rows=await d.getAllAsync<any>(enabledOnly ? 'SELECT * FROM watchlist WHERE enabled=1 ORDER BY createdAt DESC' : 'SELECT * FROM watchlist ORDER BY createdAt DESC');
    return rows.map(watchItemFromRow);
  }catch(error){if(strict) throw error; return [];}
}
export async function getWatchItem(id:string):Promise<WatchItem|null>{
  const d=await getDB(); if(!d) return null;
  try{ const r=await d.getFirstAsync<any>('SELECT * FROM watchlist WHERE id=?',[id]); if(!r) return null; return watchItemFromRow(r); }catch{return null;}
}
export async function deleteWatchItem(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM watchlist WHERE id=?',[id]); await d.runAsync('DELETE FROM observation_logs WHERE watchId=?',[id]); }catch{} }
export async function updateWatchAfterCheck(id:string, newValue:string, changed:boolean){
  const d=await getDB(); if(!d) return;
  try{
    const item=await getWatchItem(id); if(!item) return;
    await d.runAsync('UPDATE watchlist SET lastCheck=?, lastValue=?, lastChange=?, checkCount=?, changeCount=? WHERE id=?',
      [Date.now(), newValue, changed?Date.now():item.lastChange, item.checkCount+1, changed?item.changeCount+1:item.changeCount, id]);
  }catch{}
}
export async function updateWatchThresholdMeasurement(
  id:string,
  displayValue:string,
  changed:boolean,
  baselineValue:number,
  baselineUnit:string,
  lastNotifiedValue:number|null,
  strict=false,
  spoken?: { value:number; at:number },
){
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return; }
  try{
    const item=await getWatchItem(id); if(!item?.threshold) { if(strict) throw new Error('Takip eşiği bulunamadı; ölçüm baseline yazılmadı.'); return; }
    const now=Date.now();
    await d.runAsync(
      'UPDATE watchlist SET lastCheck=?, lastValue=?, lastChange=?, checkCount=?, changeCount=?, baselineValue=?, baselineUnit=?, lastNotifiedValue=?, lastSpokenValue=?, lastSpokenAt=? WHERE id=?',
      [now, displayValue, changed?now:item.lastChange, item.checkCount+1, changed?item.changeCount+1:item.changeCount, baselineValue, baselineUnit, lastNotifiedValue, spoken?.value ?? item.threshold.lastSpokenValue ?? null, spoken?.at ?? item.threshold.lastSpokenAt ?? null, id]
    );
  }catch(error){ if(strict) throw error; }
}

// --- Routines ---
export async function saveRoutine(r:Routine, strict=false){
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return; }
  try{
    await d.runAsync('INSERT OR REPLACE INTO routines (id, name, description, icon, triggerType, triggerTime, triggerInterval, triggerEvent, triggerWatchId, actions, enabled, lastRun, nextRun, runCount, createdAt, lastStatus, lastError, delivery) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      [r.id, r.name, r.description, r.icon, r.trigger.type, r.trigger.time||null, r.trigger.intervalMinutes||null, r.trigger.event||null, r.trigger.watchId||null, JSON.stringify(r.actions), r.enabled?1:0, r.lastRun, r.nextRun, r.runCount, r.createdAt, r.lastStatus || 'never', r.lastError || null, r.delivery || null]);
  }catch(e){ if(strict) throw e; console.warn('saveRoutine',e); }
}
export async function getRoutines(enabledOnly=false, strict=false):Promise<Routine[]>{
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return []; }
  try{
    const rows=await d.getAllAsync<any>(enabledOnly?'SELECT * FROM routines WHERE enabled=1 ORDER BY createdAt DESC':'SELECT * FROM routines ORDER BY createdAt DESC');
    return rows.map(r=>({ id:r.id, name:r.name, description:r.description, icon:r.icon, trigger:{ type:r.triggerType, time:r.triggerTime||undefined, intervalMinutes:r.triggerInterval||undefined, event:r.triggerEvent||undefined, watchId:r.triggerWatchId||undefined }, actions: JSON.parse(r.actions||'[]'), enabled:!!r.enabled, delivery:r.delivery||undefined, lastRun:r.lastRun, nextRun:r.nextRun, runCount:r.runCount||0, createdAt:r.createdAt, lastStatus:r.lastStatus || 'never', lastError:r.lastError || null }));
  }catch(error){if(strict) throw error; return [];}
}
export async function getRoutine(id:string):Promise<Routine|null>{
  const d=await getDB(); if(!d) return null;
  try{ const r=await d.getFirstAsync<any>('SELECT * FROM routines WHERE id=?',[id]); if(!r) return null; return { id:r.id, name:r.name, description:r.description, icon:r.icon, trigger:{ type:r.triggerType, time:r.triggerTime, intervalMinutes:r.triggerInterval, event:r.triggerEvent, watchId:r.triggerWatchId }, actions: JSON.parse(r.actions), enabled:!!r.enabled, delivery:r.delivery||undefined, lastRun:r.lastRun, nextRun:r.nextRun, runCount:r.runCount, createdAt:r.createdAt, lastStatus:r.lastStatus || 'never', lastError:r.lastError || null }; }catch{return null;}
}
export async function deleteRoutine(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM routines WHERE id=?',[id]); }catch{} }
export async function updateRoutineAfterRun(id:string, outcome:{status:'completed'|'partial'|'failed'; error?:string|null}={status:'completed'}, strict=false):Promise<void>{
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return; }
  try{
    const r=await getRoutine(id); if(!r) { if(strict) throw new Error('Rutin bulunamadı'); return; }
    const now=Date.now();
    const next = r.trigger.type==='interval' ? now + (r.trigger.intervalMinutes||60)*60*1000 : r.trigger.type==='time' ? getNextOccurrence(r.trigger.time||'20:00') : null;
    const completedCount = outcome.status === 'completed' ? r.runCount + 1 : r.runCount;
    await d.runAsync('UPDATE routines SET lastRun=?, nextRun=?, runCount=?, lastStatus=?, lastError=? WHERE id=?',[now, next, completedCount, outcome.status, outcome.error?.slice(0,500) ?? null, id]);
  }catch(error){ if(strict) throw error; }
}
function getNextOccurrence(timeStr:string):number{
  const [hh,mm]=timeStr.split(':').map(Number);
  const now=new Date(); const next=new Date(); next.setHours(hh, mm, 0,0);
  if(next.getTime()<=now.getTime()) next.setDate(next.getDate()+1);
  return next.getTime();
}
export async function ensureDefaultRoutines(){
  const existing=await getRoutines(); if(existing.length>0) return;
  const defaults:Routine[]=[
    // Varsayılan rutinler genel bildirimlerle sınırlıdır; sohbet/hafıza
    // özeti için kullanıcıdan ayrı ve açık izin gerekir.
    { id:'r1', name:'Akşam Özeti', description:'Her akşam 20:00 — genel gün özeti', icon:'moon', trigger:{type:'time', time:'20:00'}, actions:[{type:'notify', content:'Akşam özeti rutini hazır. Kişisel sohbet özeti için izin vererek yeni rutin kurabilirsin.'}], enabled:true, lastRun:null, nextRun:getNextOccurrence('20:00'), runCount:0, createdAt:Date.now() },
    { id:'r2', name:'Sabah Brifingi', description:'Her sabah 08:00 — genel brifing', icon:'sunny', trigger:{type:'time', time:'08:00'}, actions:[{type:'notify', content:'Sabah brifingi rutini hazır. Hava özeti için Ayarlar’da şehir seç; kişisel özet için ayrıca izin ver.'}], enabled:true, lastRun:null, nextRun:getNextOccurrence('08:00'), runCount:0, createdAt:Date.now()+1 },
    { id:'r3', name:'Odak Asistanı', description:'17:00-22:00 aktif saatlerde önemli bildirimleri öne çıkar', icon:'radio', trigger:{type:'interval', intervalMinutes:30}, actions:[{type:'notify', content:'Odak kontrolü'}], enabled:false, lastRun:null, nextRun:Date.now()+30*60*1000, runCount:0, createdAt:Date.now()+2 },
    { id:'r4', name:'Haftalık Hafıza', description:'Pazar 21:00 — kişisel özet için ayrıca izin gerekir', icon:'archive', trigger:{type:'time', time:'21:00'}, actions:[{type:'notify', content:'Haftalık kişisel özet, açık izinle kurulan ayrı bir rutin olarak kullanılabilir.'}], enabled:false, lastRun:null, nextRun:getNextOccurrence('21:00'), runCount:0, createdAt:Date.now()+3 },
  ];
  for(const r of defaults) await saveRoutine(r);
}

// --- Observation Logs ---
export async function saveObservationLog(log:ObservationLog, strict=false){
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return; }
  try{ await d.runAsync('INSERT INTO observation_logs (id, watchId, watchQuery, oldValue, newValue, changed, summary, timestamp, sourceUrl, measurementAt, numericValue, measurementUnit) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',[log.id, log.watchId, log.watchQuery, log.oldValue, log.newValue, log.changed?1:0, log.summary, log.timestamp, log.sourceUrl ?? null, log.measurementAt ?? null, log.numericValue ?? null, log.measurementUnit ?? null]); }catch(error){ if(strict) throw error; }
}
export async function getObservationLogs(limit=50, watchId?:string, strict=false):Promise<ObservationLog[]>{
  const d=await getDB(); if(!d) { if(strict) throw new Error('Veritabanı açılamadı'); return []; }
  try{
    let rows:any[];
    if(watchId) rows=await d.getAllAsync<any>('SELECT * FROM observation_logs WHERE watchId=? ORDER BY timestamp DESC LIMIT ?',[watchId, limit]);
    else rows=await d.getAllAsync<any>('SELECT * FROM observation_logs ORDER BY timestamp DESC LIMIT ?',[limit]);
    return rows.map(observationFromRow);
  }catch(error){if(strict) throw error; return [];}
}
export async function getRecentAlerts(limit=20):Promise<ObservationLog[]>{
  const d=await getDB(); if(!d) return [];
  try{ const rows=await d.getAllAsync<any>('SELECT * FROM observation_logs WHERE changed=1 ORDER BY timestamp DESC LIMIT ?',[limit]); return rows.map(observationFromRow); }catch{return [];}
}

function observationFromRow(r:any):ObservationLog {
  return { id:r.id, watchId:r.watchId, watchQuery:r.watchQuery, oldValue:r.oldValue, newValue:r.newValue, changed:!!r.changed, summary:r.summary, timestamp:r.timestamp,
    ...(r.sourceUrl ? { sourceUrl:r.sourceUrl } : {}), ...(Number.isFinite(r.measurementAt) ? { measurementAt:r.measurementAt } : {}),
    ...(Number.isFinite(r.numericValue) ? { numericValue:r.numericValue } : {}), ...(r.measurementUnit ? { measurementUnit:r.measurementUnit } : {}) };
}

// --- Kullanım ölçümü ---
export interface UsageRow {
  model:string; tag:string; ms:number; tokensIn:number; tokensOut:number; ok:number; streamed:number; at:number;
}
export async function saveUsageRow(row:UsageRow){
  const d=await getDB(); if(!d) return;
  try{
    await d.runAsync('INSERT INTO usage (model, tag, ms, tokensIn, tokensOut, ok, streamed, at) VALUES (?,?,?,?,?,?,?,?)',
      [row.model, row.tag, row.ms, row.tokensIn, row.tokensOut, row.ok, row.streamed, row.at]);
    // 30 günden eski kayıtları temizle (tablo şişmesin)
    if (Math.random() < 0.05) {
      await d.runAsync('DELETE FROM usage WHERE at < ?', [Date.now() - 30*24*60*60*1000]);
    }
  }catch(e){ console.warn('[DBERR] saveUsageRow:', e instanceof Error?e.message:e); }
}
export async function getUsageSince(since:number):Promise<UsageRow[]>{
  const d=await getDB(); if(!d) return [];
  try{ return await d.getAllAsync<UsageRow>('SELECT * FROM usage WHERE at >= ? ORDER BY at DESC LIMIT 2000',[since]); }catch{return [];}
}
