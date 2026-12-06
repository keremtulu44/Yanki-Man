/**
 * Yankı — akıllı istek hattı
 * router (yerel) → hafıza bağlamı → tek API çağrısı (akış) → yanıt
 *
 * Tek çağrı ilkesi: yönlendirme için ayrı model çağrılmaz.
 */
import { ChatMessage, chatWithYanki, isApiReady } from './apiwrapper';
import { buildSmartContext } from './memory';
import { getChatHistory } from './storage';
import { resolveModel, systemAddon, RouteDecision } from './router';
import { cacheKey, getCached, isCacheable, setCached } from './cache';

export interface AskSmartOptions {
  text: string;
  /** 'auto' | 'fast' | 'fleet' | 'deep' | 'web' */
  selectedModel: string;
  previousModel?: string;
  onDelta?: (chunk: string, full: string) => void;
  onRoute?: (route: RouteDecision) => void;
  signal?: AbortSignal;
  /** Ölçüm etiketi */
  tag?: string;
}

export interface AskSmartResult {
  text: string;
  route: RouteDecision;
  ms: number;
  cached: boolean;
  tokens: { input: number; output: number };
}

export async function askYankiSmart(opts: AskSmartOptions): Promise<AskSmartResult> {
  if (!isApiReady()) {
    throw new Error('API yapılandırılmamış. Ayarlar → API anahtarı bölümünü doldur.');
  }

  const route = resolveModel(opts.selectedModel, opts.text, opts.previousModel);
  opts.onRoute?.(route);

  // Önbellek: aynı soru kısa sürede tekrar sorulduysa hiç istek atmadan dön.
  if (isCacheable(route)) {
    const hit = getCached(cacheKey(route, opts.text));
    if (hit) {
      // UI aynı şekilde dolsun diye tek parça halinde gönderilir
      opts.onDelta?.(hit.text, hit.text);
      return { text: hit.text, route, ms: 0, cached: true, tokens: { input: 0, output: 0 } };
    }
  }

  const all = await getChatHistory(200);
  const light = route.kind === 'quick';
  const context = await buildSmartContext(opts.text, all, {
    light,
    keepRecent: route.historyLimit,
  });

  const messages: ChatMessage[] = [
    { role: 'system', content: systemAddon(route) },
    ...context,
    { role: 'user', content: opts.text },
  ];

  const t0 = Date.now();
  const text = await chatWithYanki(messages, {
    model: route.model,
    max_tokens: route.maxTokens,
    temperature: route.temperature,
    timeoutMs: route.kind === 'deep' ? 60_000 : 30_000,
    onDelta: opts.onDelta,
    signal: opts.signal,
    tag: opts.tag || route.kind,
  });

  const inputChars = messages.map((m) => m.content).join(' ').length;
  setCached(cacheKey(route, opts.text), text, route);
  return {
    text,
    route,
    ms: Date.now() - t0,
    cached: false,
    tokens: {
      input: Math.ceil(inputChars / 3.5),
      output: Math.ceil(text.length / 3.5),
    },
  };
}
