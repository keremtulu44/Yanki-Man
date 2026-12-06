/**
 * Yankı - ApiWrapper istemcisi
 * OpenAI uyumlu endpoint: POST /v1/chat/completions
 */

import Constants from 'expo-constants';

export type YankiModel = 'fast' | 'fleet' | 'deep' | 'web' | 'code' | 'vision';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface YankiChatOptions {
  model?: YankiModel | string;
  temperature?: number;
  max_tokens?: number;
  stream?: boolean;
}

const DEFAULT_SYSTEM_PROMPT = `Sen Yankı'sın — kişisel bir AI asistanısın.

Kişilik:
- Kısa ve öz cevap ver. Gereksiz giriş yapma.
- Konu detay gerektiriyorsa uzat, örnek ver, açıkla.
- Türkçe konuş, İngilizce kelimeler karışabilir (TR+EN doğal).
- Kulaklıkla dinleniyorsun — uzun paragraflar değil, akıcı konuşma dili.
- Samimi, özenli, "gece radyosu" hissi: sıcak, sakin, güvenilir.
- Asla "AI dil modeli" gibi konuşma. Doğal ol.

Saat: {{time}} | Kullanıcı kulaklık takılı, eller serbest.
`;

function getConfig() {
  // @ts-ignore - expo extra
  const extra = Constants.expoConfig?.extra ?? {};
  return {
    url: (process.env.EXPO_PUBLIC_APIWRAPPER_URL || extra.apiwrapperUrl || '').trim(),
    key: (process.env.EXPO_PUBLIC_APIWRAPPER_KEY || extra.apiwrapperKey || '').trim(),
    modelFast: process.env.EXPO_PUBLIC_MODEL_FAST || 'fast',
    modelFleet: process.env.EXPO_PUBLIC_MODEL_FLEET || 'fleet',
    modelDeep: process.env.EXPO_PUBLIC_MODEL_DEEP || 'deep',
    modelWeb: process.env.EXPO_PUBLIC_MODEL_WEB || 'web',
  };
}

function buildSystemPrompt(): string {
  const now = new Date();
  const timeStr = now.toLocaleString('tr-TR', {
    timeZone: 'Europe/Istanbul',
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  return DEFAULT_SYSTEM_PROMPT.replace('{{time}}', timeStr);
}

export async function chatWithYanki(
  messages: ChatMessage[],
  options: YankiChatOptions = {}
): Promise<string> {
  const cfg = getConfig();
  const model = options.model || cfg.modelFast || 'fast';

  if (!cfg.url) {
    throw new Error('API URL ayarlı değil. .env dosyasında EXPO_PUBLIC_APIWRAPPER_URL doldur.');
  }
  if (!cfg.key || cfg.key.includes('buraya-gercek')) {
    throw new Error('API anahtarı ayarlı değil. .env dosyasında EXPO_PUBLIC_APIWRAPPER_KEY doldur.');
  }

  const fullMessages: ChatMessage[] = [
    { role: 'system', content: buildSystemPrompt() },
    ...messages,
  ];

  const body = {
    model,
    messages: fullMessages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.max_tokens ?? 1000,
    stream: false,
  };

  const res = await fetch(cfg.url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.key}`,
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`ApiWrapper hatası [${res.status}]: ${text.slice(0, 500)}`);
  }

  const data = await res.json();

  // OpenAI uyumlu response
  const content: string | undefined =
    data.choices?.[0]?.message?.content ??
    data.choices?.[0]?.text ??
    data.content ??
    data.response;

  if (!content) {
    throw new Error('ApiWrapper boş yanıt döndü: ' + JSON.stringify(data).slice(0, 500));
  }

  return content.trim();
}

// Kolay kullanım: tek soru sor
export async function askYanki(
  userText: string,
  history: ChatMessage[] = [],
  model: YankiModel = 'fast'
): Promise<string> {
  return chatWithYanki([...history, { role: 'user', content: userText }], { model });
}

export function getApiConfig() {
  return getConfig();
}
