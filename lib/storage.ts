/**
 * Yankı - Yerel Veri (SQLite + SecureStore)
 * Faz 2 için hazır, Faz 1a'da in-memory fallback
 */

import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';

export interface ChatRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string;
  createdAt: number;
}

// SecureStore - API keys gibi hassas veriler (opsiyonel)
export async function saveSecure(key: string, value: string) {
  try {
    await SecureStore.setItemAsync(key, value);
  } catch {}
}
export async function getSecure(key: string) {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}
export async function deleteSecure(key: string) {
  try {
    await SecureStore.deleteItemAsync(key);
  } catch {}
}

// SQLite - Faz 2: sohbet geçmişi, hatırlatıcılar, hafıza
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
      CREATE TABLE IF NOT EXISTS reminders (
        id TEXT PRIMARY KEY NOT NULL,
        text TEXT NOT NULL,
        dueAt INTEGER NOT NULL,
        done INTEGER DEFAULT 0
      );
    `);
    return db;
  } catch (e) {
    console.warn('SQLite init failed', e);
    return null;
  }
}

export async function saveChatMessage(msg: ChatRecord) {
  const database = await getDB();
  if (!database) return;
  try {
    await database.runAsync(
      'INSERT OR REPLACE INTO chats (id, role, content, model, createdAt) VALUES (?, ?, ?, ?, ?)',
      [msg.id, msg.role, msg.content, msg.model || null, msg.createdAt]
    );
  } catch {}
}

export async function getChatHistory(limit = 100): Promise<ChatRecord[]> {
  const database = await getDB();
  if (!database) return [];
  try {
    return await database.getAllAsync<ChatRecord>(
      'SELECT * FROM chats ORDER BY createdAt ASC LIMIT ?',
      [limit]
    );
  } catch {
    return [];
  }
}

export async function clearHistory() {
  const database = await getDB();
  if (!database) return;
  try {
    await database.execAsync('DELETE FROM chats');
  } catch {}
}
