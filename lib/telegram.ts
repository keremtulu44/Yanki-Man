/**
 * Yankı Faz 4 - Telegram Bot Entegrasyonu
 * Mevcut sistem: ApiWrapper + Telegram Bot API
 * - Bot token + chatId ile çift yönlü
 * - Outbound: Yankı → Telegram (hatırlatıcı, özet, sorular)
 * - Inbound: Telegram getUpdates poll → Yankı'ya sor
 */
import { getSecure, saveSecure, saveChatMessage } from './storage';
import { askYankiSmart } from './assistant';

export interface TelegramConfig {
  botToken: string;
  chatId: string;
  enabled: boolean;
}

const SECURE_BOT_TOKEN = 'telegram_bot_token';
const SECURE_CHAT_ID = 'telegram_chat_id';
const SECURE_ENABLED = 'telegram_enabled';

export async function getTelegramConfig(): Promise<TelegramConfig> {
  const [token, chatId, enabled] = await Promise.all([
    getSecure(SECURE_BOT_TOKEN),
    getSecure(SECURE_CHAT_ID),
    getSecure(SECURE_ENABLED),
  ]);
  return {
    botToken: token || '',
    chatId: chatId || '',
    enabled: enabled === 'true',
  };
}

/**
 * Telegram yapılandırmasını SecureStore'a yazar.
 *
 * DÖNÜŞ: en az bir yazma başarısız olursa `false`. Çağıran taraf bunu
 * kullanıcıya göstermeli — aksi halde "kaydedildi" sanıp token'ı
 * kaybediyoruz. Token artık SQLite'a düz metin yedeklenmiyor (bkz.
 * lib/storage.ts saveSecure), bu yüzden başarısızlık SESSİZ OLAMAZ.
 */
export async function saveTelegramConfig(cfg: TelegramConfig): Promise<boolean> {
  stopTelegramPolling(); // revoke the old chat before changing any credentials
  const r = await Promise.all([
    saveSecure(SECURE_BOT_TOKEN, cfg.botToken),
    saveSecure(SECURE_CHAT_ID, cfg.chatId),
    saveSecure(SECURE_ENABLED, cfg.enabled ? 'true' : 'false'),
  ]);
  return r.every(Boolean);
}

export async function isTelegramConfigured(): Promise<boolean> {
  const c = await getTelegramConfig();
  return !!c.botToken && !!c.chatId && c.enabled;
}

// Telegram API helpers
function telegramApiUrl(token: string, method: string): string {
  return `https://api.telegram.org/bot${token}/${method}`;
}

export async function sendTelegramMessage(text: string, cfgOverride?: TelegramConfig): Promise<boolean> {
  const cfg = cfgOverride || await getTelegramConfig();
  if (!cfg.botToken || !cfg.chatId) throw new Error('Telegram botToken/chatId eksik. Ayarlardan ekle.');
  const url = telegramApiUrl(cfg.botToken, 'sendMessage');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chat_id: cfg.chatId,
      text: text.slice(0, 4096),
      parse_mode: 'Markdown',
    }),
  });
  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Telegram send failed ${res.status}: ${t.slice(0,300)}`);
  }
  return true;
}

export async function testTelegramConnection(token: string, chatId: string): Promise<string> {
  // getMe
  const meRes = await fetch(telegramApiUrl(token, 'getMe'));
  if (!meRes.ok) throw new Error('Bot token geçersiz');
  const me = await meRes.json();
  const botName = me.result?.username || 'unknown';
  // send test
  await sendTelegramMessage(`🔔 Yankı test — bot @${botName} aktif`, { botToken: token, chatId, enabled: true });
  return botName;
}

// Polling - getUpdates
export interface TgUpdate {
  update_id: number;
  message?: { message_id: number; text?: string; chat: { id: number }; from: { username?: string } };
}

let pollOffset = 0;
let pollTimer: any = null;
let pollInFlight = false;
let pollGeneration = 0;

export async function fetchTelegramUpdates(token: string): Promise<TgUpdate[]> {
  const url = `${telegramApiUrl(token, 'getUpdates')}?offset=${pollOffset}&timeout=0`;
  const res = await fetch(url);
  if (!res.ok) return [];
  const data = await res.json();
  if (!data.ok) return [];
  return data.result || [];
}

/** Replacing or stopping a pending start invalidates its generation. */
export async function startTelegramPolling(onMessage: (text: string, chatId: string) => Promise<string | void>, intervalMs = 15000): Promise<void> {
  stopTelegramPolling();
  const generation = pollGeneration;
  const cfg = await getTelegramConfig();
  if (generation !== pollGeneration || !cfg.enabled || !cfg.botToken || !cfg.chatId.trim()) return;

  // load offset from storage?
  const storedOffset = await getSecure('telegram_poll_offset');
  if (generation !== pollGeneration) return;
  if (storedOffset) pollOffset = parseInt(storedOffset, 10) || 0;

  pollTimer = setInterval(async () => {
    if (pollInFlight || generation !== pollGeneration) return;
    pollInFlight = true;
    try {
      const updates = await fetchTelegramUpdates(cfg.botToken);
      if (generation !== pollGeneration) return;
      for (const u of updates) {
        if (generation !== pollGeneration) return;
        if (u.update_id < pollOffset) continue;
        pollOffset = u.update_id + 1;
        await saveSecure('telegram_poll_offset', String(pollOffset));
        if (generation !== pollGeneration) return;
        const msg = u.message;
        // A bot can receive messages from anyone who discovers it. Only the
        // explicitly configured chat can invoke the assistant or see context.
        if (!msg?.text || String(msg.chat?.id) !== cfg.chatId.trim()) continue;
        const text = msg.text.trim();
        if (!text) continue;
        // ignore commands like /start
        if (text.startsWith('/')) continue;

        // Same intent-gated personal context as the local chat. Telegram is
        // a read-only chat surface: it does not execute write actions.
        let reply = '';
        try {
          const result = await askYankiSmart({ text, selectedModel: 'auto', tag: 'telegram' });
          reply = result.text;
        } catch (e:any) { reply = `Hata: ${e.message}`; }
        if (generation !== pollGeneration) return;

        // Telegram'a gönder
        try { await sendTelegramMessage(reply, cfg); } catch {}
        if (generation !== pollGeneration) return;

        // Yankı'ya kaydet
        await saveChatMessage({ id: `tg-${Date.now()}-${u.update_id}`, role:'user', content:`[Telegram] ${text}`, createdAt: Date.now() });
        await saveChatMessage({ id: `tg-a-${Date.now()}-${u.update_id}`, role:'assistant', content: reply, createdAt: Date.now()+1 });
        if (generation === pollGeneration) { try { await onMessage(text, String(msg.chat.id)); } catch {} }
      }
    } catch (e) { console.warn('telegram poll', e); } finally { pollInFlight = false; }
  }, intervalMs);
}

export function stopTelegramPolling() {
  pollGeneration++;
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
}

// Helper: hatırlatıcı tetiklendiğinde Telegram'a da gönder
export async function notifyTelegramReminder(reminderText: string): Promise<void> {
  const cfg = await getTelegramConfig();
  if (!cfg.enabled) return;
  try { await sendTelegramMessage(`⏰ Hatırlatıcı: ${reminderText}`); } catch {}
}
