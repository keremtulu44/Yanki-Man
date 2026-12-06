/**
 * Yankı - Yerel Veri (SQLite + SecureStore)
 * Faz 2: sohbet + hatırlatıcı
 * Faz 3: hafıza (özet + memory) + arama
 * Faz 4: telegram config
 */
import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { Message, Reminder } from './types';

// --- SecureStore ---
export async function saveSecure(key: string, value: string) { try { await SecureStore.setItemAsync(key, value); } catch {} }
export async function getSecure(key: string) { try { return await SecureStore.getItemAsync(key); } catch { return null; } }
export async function deleteSecure(key: string) { try { await SecureStore.deleteItemAsync(key); } catch {} }

// --- SQLite ---
let db: SQLite.SQLiteDatabase | null = null;
export async function getDB(): Promise<SQLite.SQLiteDatabase | null> {
  if (db) return db;
  try {
    db = await SQLite.openDatabaseAsync('yanki.db');
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS chats (
        id TEXT PRIMARY KEY NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        model TEXT,
        createdAt INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_chats_createdAt ON chats(createdAt);
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        text TEXT NOT NULL,
        dueAt INTEGER NOT NULL,
        done INTEGER DEFAULT 0,
        createdAt INTEGER NOT NULL,
        notificationId TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_reminders_dueAt ON reminders(dueAt);
      CREATE INDEX IF NOT EXISTS idx_reminders_done ON reminders(done);
      -- Faz 3: hafıza
      CREATE TABLE IF NOT EXISTS memories (
        id TEXT PRIMARY KEY NOT NULL,
        text TEXT NOT NULL,
        sourceChatIds TEXT,
        createdAt INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_memories_createdAt ON memories(createdAt);
      CREATE TABLE IF NOT EXISTS summaries (
        id TEXT PRIMARY KEY NOT NULL,
        periodStart INTEGER NOT NULL,
        periodEnd INTEGER NOT NULL,
        summary TEXT NOT NULL,
        messageCount INTEGER,
        createdAt INTEGER NOT NULL
      );
      -- Faz 4: telegram
      CREATE TABLE IF NOT EXISTS telegram_queue (
        id TEXT PRIMARY KEY NOT NULL,
        chatId TEXT NOT NULL,
        text TEXT NOT NULL,
        direction TEXT NOT NULL,
        status TEXT NOT NULL,
        createdAt INTEGER NOT NULL
      );
    `);
    return db;
  } catch (e) { console.warn('SQLite init failed', e); return null; }
}

// --- Chats ---
export interface ChatRecord { id: string; role: 'user'|'assistant'; content: string; model?: string; createdAt: number; }
export async function saveChatMessage(msg: ChatRecord) {
  const d = await getDB(); if (!d) return;
  try { await d.runAsync('INSERT OR REPLACE INTO chats (id, role, content, model, createdAt) VALUES (?, ?, ?, ?, ?)', [msg.id, msg.role, msg.content, msg.model||null, msg.createdAt]); } catch {}
}
export async function getChatHistory(limit=200): Promise<ChatRecord[]> {
  const d = await getDB(); if (!d) return [];
  try { return await d.getAllAsync<ChatRecord>('SELECT * FROM chats ORDER BY createdAt ASC LIMIT ?', [limit]); } catch { return []; }
}
export async function searchChatHistory(query: string, limit=50): Promise<ChatRecord[]> {
  const d = await getDB(); if (!d) return [];
  try { return await d.getAllAsync<ChatRecord>('SELECT * FROM chats WHERE content LIKE ? ORDER BY createdAt DESC LIMIT ?', [`%${query}%`, limit]); } catch { return []; }
}
export async function deleteChatMessage(id: string) { const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM chats WHERE id=?',[id]); }catch{} }
export async function clearHistory() { const d=await getDB(); if(!d) return; try{ await d.execAsync('DELETE FROM chats'); }catch{} }
export async function getChatCount(): Promise<number> { const d=await getDB(); if(!d) return 0; try{ const r=await d.getFirstAsync<{c:number}>('SELECT COUNT(*) as c FROM chats'); return r?.c??0;}catch{return 0;} }
export async function getRecentChats(limit=20): Promise<ChatRecord[]> {
  const d=await getDB(); if(!d) return [];
  try { return await d.getAllAsync<ChatRecord>('SELECT * FROM chats ORDER BY createdAt DESC LIMIT ?', [limit]); } catch { return []; }
}
export async function getChatsByTimeRange(start:number, end:number): Promise<ChatRecord[]> {
  const d=await getDB(); if(!d) return [];
  try { return await d.getAllAsync<ChatRecord>('SELECT * FROM chats WHERE createdAt BETWEEN ? AND ? ORDER BY createdAt ASC', [start,end]); } catch { return []; }
}

// --- Reminders ---
export async function saveReminder(r: Reminder) {
  const d=await getDB(); if(!d) return;
  try{ await d.runAsync('INSERT OR REPLACE INTO reminders (id, text, dueAt, done, createdAt, notificationId) VALUES (?, ?, ?, ?, ?, ?)', [r.id, r.text, r.dueAt, r.done?1:0, r.createdAt, r.notificationId||null]); }catch(e){console.warn(e);}
}
export async function getReminders(filter:'all'|'pending'|'done'='all'): Promise<Reminder[]> {
  const d=await getDB(); if(!d) return [];
  try{
    let rows:any[];
    if(filter==='pending') rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=0 ORDER BY dueAt ASC');
    else if(filter==='done') rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=1 ORDER BY dueAt DESC');
    else rows=await d.getAllAsync<any>('SELECT * FROM reminders ORDER BY dueAt ASC');
    return rows.map(r=>({ id:r.id, text:r.text, dueAt:r.dueAt, done:!!r.done, createdAt:r.createdAt, notificationId:r.notificationId||undefined }));
  }catch{return [];}
}
export async function getPendingReminders(): Promise<Reminder[]> { return getReminders('pending'); }
export async function updateReminderDone(id:string, done:boolean){ const d=await getDB(); if(!d) return; try{ await d.runAsync('UPDATE reminders SET done=? WHERE id=?',[done?1:0,id]); }catch{} }
export async function deleteReminder(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM reminders WHERE id=?',[id]); }catch{} }
export async function getOverdueReminders(): Promise<Reminder[]>{ const d=await getDB(); if(!d) return []; try{ const rows=await d.getAllAsync<any>('SELECT * FROM reminders WHERE done=0 AND dueAt <= ?',[Date.now()]); return rows.map(r=>({ ...r, done:!!r.done })); }catch{return [];} }
export async function clearDoneReminders(){ const d=await getDB(); if(!d) return; try{ await d.execAsync('DELETE FROM reminders WHERE done=1'); }catch{} }

// --- Faz 3: Memories ---
export interface MemoryRecord { id:string; text:string; sourceChatIds?:string; createdAt:number; }
export async function saveMemory(text:string, sourceChatIds:string[]=[]): Promise<MemoryRecord> {
  const d=await getDB(); if(!d) throw new Error('DB yok');
  const rec: MemoryRecord = { id: Date.now().toString(36)+Math.random().toString(36).slice(2,5), text, sourceChatIds: sourceChatIds.join(','), createdAt: Date.now() };
  await d.runAsync('INSERT INTO memories (id, text, sourceChatIds, createdAt) VALUES (?,?,?,?)', [rec.id, rec.text, rec.sourceChatIds||'', rec.createdAt]);
  return rec;
}
export async function getMemories(limit=50): Promise<MemoryRecord[]> {
  const d=await getDB(); if(!d) return [];
  try{ return await d.getAllAsync<MemoryRecord>('SELECT * FROM memories ORDER BY createdAt DESC LIMIT ?',[limit]); }catch{return [];}
}
export async function searchMemories(query:string, limit=20): Promise<MemoryRecord[]> {
  const d=await getDB(); if(!d) return [];
  try{ return await d.getAllAsync<MemoryRecord>('SELECT * FROM memories WHERE text LIKE ? ORDER BY createdAt DESC LIMIT ?', [`%${query}%`, limit]); }catch{return [];}
}
export async function deleteMemory(id:string){ const d=await getDB(); if(!d) return; try{ await d.runAsync('DELETE FROM memories WHERE id=?',[id]); }catch{} }

// Summaries
export interface SummaryRecord { id:string; periodStart:number; periodEnd:number; summary:string; messageCount:number; createdAt:number; }
export async function saveSummary(rec: SummaryRecord){ const d=await getDB(); if(!d) return; try{ await d.runAsync('INSERT OR REPLACE INTO summaries (id, periodStart, periodEnd, summary, messageCount, createdAt) VALUES (?,?,?,?,?,?)',[rec.id, rec.periodStart, rec.periodEnd, rec.summary, rec.messageCount, rec.createdAt]); }catch{} }
export async function getSummaries(limit=10): Promise<SummaryRecord[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<SummaryRecord>('SELECT * FROM summaries ORDER BY periodEnd DESC LIMIT ?',[limit]); }catch{return [];} }
export async function getLatestSummary(): Promise<SummaryRecord|null>{ const d=await getDB(); if(!d) return null; try{ return await d.getFirstAsync<SummaryRecord>('SELECT * FROM summaries ORDER BY periodEnd DESC LIMIT 1')||null; }catch{return null;} }

// --- Faz 4: Telegram queue (offline sync) ---
export interface TelegramQueueRow { id:string; chatId:string; text:string; direction:'in'|'out'; status:'pending'|'sent'|'failed'; createdAt:number; }
export async function enqueueTelegramMessage(chatId:string, text:string, direction:'in'|'out'): Promise<void> {
  const d=await getDB(); if(!d) return;
  const id = Date.now().toString(36)+Math.random().toString(36).slice(2,5);
  try{ await d.runAsync('INSERT INTO telegram_queue (id, chatId, text, direction, status, createdAt) VALUES (?,?,?,?,?,?)',[id, chatId, text, direction, 'pending', Date.now()]); }catch{}
}
export async function getTelegramQueue(): Promise<TelegramQueueRow[]>{ const d=await getDB(); if(!d) return []; try{ return await d.getAllAsync<any>('SELECT * FROM telegram_queue ORDER BY createdAt DESC LIMIT 50'); }catch{return [];} }
