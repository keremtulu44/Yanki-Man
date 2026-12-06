/**
 * Yankı - Yerel Veri (SQLite + SecureStore)
 * Faz 2: Sohbet geçmişi + hatırlatıcılar — internetsiz görünür
 */

import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import { Message, Reminder } from './types';

// --- SecureStore ---
export async function saveSecure(key: string, value: string) {
  try { await SecureStore.setItemAsync(key, value); } catch {}
}
export async function getSecure(key: string) {
  try { return await SecureStore.getItemAsync(key); } catch { return null; }
}
export async function deleteSecure(key: string) {
  try { await SecureStore.deleteItemAsync(key); } catch {}
}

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
    `);
    return db;
  } catch (e) {
    console.warn('SQLite init failed', e);
    return null;
  }
}

// --- Chats ---
export interface ChatRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  createdAt: number;
}

export async function saveChatMessage(msg: ChatRecord) {
  const d = await getDB();
  if (!d) return;
  try {
    await d.runAsync(
      'INSERT OR REPLACE INTO chats (id, role, content, model, createdAt) VALUES (?, ?, ?, ?, ?)',
      [msg.id, msg.role, msg.content, msg.model || null, msg.createdAt]
    );
  } catch (e) { console.warn('saveChatMessage', e); }
}

export async function getChatHistory(limit = 200): Promise<ChatRecord[]> {
  const d = await getDB();
  if (!d) return [];
  try {
    return await d.getAllAsync<ChatRecord>(
      'SELECT * FROM chats ORDER BY createdAt ASC LIMIT ?',
      [limit]
    );
  } catch { return []; }
}

export async function searchChatHistory(query: string, limit = 50): Promise<ChatRecord[]> {
  const d = await getDB();
  if (!d) return [];
  try {
    return await d.getAllAsync<ChatRecord>(
      `SELECT * FROM chats WHERE content LIKE ? ORDER BY createdAt DESC LIMIT ?`,
      [`%${query}%`, limit]
    );
  } catch { return []; }
}

export async function deleteChatMessage(id: string) {
  const d = await getDB();
  if (!d) return;
  try { await d.runAsync('DELETE FROM chats WHERE id = ?', [id]); } catch {}
}

export async function clearHistory() {
  const d = await getDB();
  if (!d) return;
  try { await d.execAsync('DELETE FROM chats'); } catch {}
}

export async function getChatCount(): Promise<number> {
  const d = await getDB();
  if (!d) return 0;
  try {
    const r = await d.getFirstAsync<{ c: number }>('SELECT COUNT(*) as c FROM chats');
    return r?.c ?? 0;
  } catch { return 0; }
}

// --- Reminders ---
export async function saveReminder(r: Reminder) {
  const d = await getDB();
  if (!d) return;
  try {
    await d.runAsync(
      'INSERT OR REPLACE INTO reminders (id, text, dueAt, done, createdAt, notificationId) VALUES (?, ?, ?, ?, ?, ?)',
      [r.id, r.text, r.dueAt, r.done ? 1 : 0, r.createdAt, r.notificationId || null]
    );
  } catch (e) { console.warn('saveReminder', e); }
}

export async function getReminders(filter: 'all' | 'pending' | 'done' = 'all'): Promise<Reminder[]> {
  const d = await getDB();
  if (!d) return [];
  try {
    let rows: any[];
    if (filter === 'pending') {
      rows = await d.getAllAsync<any>('SELECT * FROM reminders WHERE done = 0 ORDER BY dueAt ASC');
    } else if (filter === 'done') {
      rows = await d.getAllAsync<any>('SELECT * FROM reminders WHERE done = 1 ORDER BY dueAt DESC');
    } else {
      rows = await d.getAllAsync<any>('SELECT * FROM reminders ORDER BY dueAt ASC');
    }
    return rows.map((r) => ({
      id: r.id,
      text: r.text,
      dueAt: r.dueAt,
      done: !!r.done,
      createdAt: r.createdAt,
      notificationId: r.notificationId || undefined,
    }));
  } catch { return []; }
}

export async function getPendingReminders(): Promise<Reminder[]> {
  return getReminders('pending');
}

export async function updateReminderDone(id: string, done: boolean) {
  const d = await getDB();
  if (!d) return;
  try { await d.runAsync('UPDATE reminders SET done = ? WHERE id = ?', [done ? 1 : 0, id]); } catch {}
}

export async function deleteReminder(id: string) {
  const d = await getDB();
  if (!d) return;
  try { await d.runAsync('DELETE FROM reminders WHERE id = ?', [id]); } catch {}
}

export async function getOverdueReminders(): Promise<Reminder[]> {
  const d = await getDB();
  if (!d) return [];
  try {
    const rows = await d.getAllAsync<any>('SELECT * FROM reminders WHERE done = 0 AND dueAt <= ?', [Date.now()]);
    return rows.map((r) => ({ ...r, done: !!r.done }));
  } catch { return []; }
}

export async function clearDoneReminders() {
  const d = await getDB();
  if (!d) return;
  try { await d.execAsync('DELETE FROM reminders WHERE done = 1'); } catch {}
}
