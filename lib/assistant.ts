/**
 * Yankı — akıllı istek hattı
 * router (yerel) → hafıza bağlamı → tek API çağrısı (akış) → yanıt
 *
 * Tek çağrı ilkesi: yönlendirme için ayrı model çağrılmaz.
 */
import { ChatMessage, chatWithYanki, isApiReady } from './apiwrapper';
import { buildSmartContext } from './memory';
import { getChatHistory } from './storage';
import { resolveModel, routeIntent, systemAddon, RouteDecision } from './router';
import { ResearchContextSnapshot, researchContextMessage } from './assistant-context';
import { extractSources } from './research-map';

export interface AskSmartOptions {
  text: string;
  /** 'auto' | 'fast' | 'fleet' | 'deep' | 'web' */
  selectedModel: string;
  previousModel?: string;
  /** Prevent the asynchronously persisted current message being sent twice. */
  currentMessageId?: string;
  /** Explicitly selected research card; no action is executed from its content. */
  researchContext?: ResearchContextSnapshot;
  onDelta?: (chunk: string, full: string) => void;
  onRoute?: (route: RouteDecision) => void;
  /** Bu turda modele gönderilen yerel veri kategorileri (içerik değil). */
  onContext?: (labels: string[]) => void;
  signal?: AbortSignal;
  /** Ölçüm etiketi */
  tag?: string;
}

export interface AskSmartResult {
  text: string;
  route: RouteDecision;
  ms: number;
  cached: boolean;
  contextLabels: string[];
  actualModel: string;
  tokens: { input: number; output: number };
  /** Present for web/research turns so detail actions reuse this answer without searching again. */
  researchContext?: ResearchContextSnapshot;
}

export async function askYankiSmart(opts: AskSmartOptions): Promise<AskSmartResult> {
  if (!isApiReady()) {
    throw new Error('API yapılandırılmamış. Ayarlar → API anahtarı bölümünü doldur.');
  }

  // A selected research snapshot is data, not permission to search again.
  // Even a manually selected web model cannot start a new search on a detail turn.
  const explicitSearch = routeIntent(opts.text).kind === 'web';
  const selectedModel = opts.researchContext && !explicitSearch && opts.selectedModel === 'web' ? 'fleet' : opts.selectedModel;
  const route = resolveModel(selectedModel, opts.text, opts.previousModel);
  opts.onRoute?.(route);

  // Yanıt geçmişe ve değişebilen yerel verilere bağlıdır. Yalnız soru metniyle
  // önbellek kullanmak bayat veya başka bağlama ait cevaplara yol açar.
  const all = await getChatHistory(200);
  const light = route.kind === 'quick';
  const context = await buildSmartContext(opts.text, all, {
    light,
    keepRecent: route.historyLimit,
    currentMessageId: opts.currentMessageId,
  });

  const personal = context.find((item) => item.role === 'system' && item.content.startsWith('[KULLANICININ YEREL VERİLERİ'))?.content || '';
  const contextLabels = [
    ['NOT/KAYITLAR', 'Kayıtlar'], ['GÖREV/PROJE KAYITLARI', 'Görevler'],
    ['NOT/GÖREV KAYITLARI', 'Kayıtlar'], ['BEKLEYEN HATIRLATICILAR', 'Hatırlatıcılar'],
    ['ETKİN TAKİPLER', 'Takipler'], ['ETKİN RUTİNLER', 'Rutinler'],
    ['ARAŞTIRMA GEÇMİŞİ', 'Araştırmalar'], ['KAYITLI HAFIZA', 'Hafıza'],
  ].filter(([marker]) => personal.includes(marker)).map(([, label]) => label);
  if (context.some((item) => item.role === 'system' && item.content.startsWith('[HAFIZA'))) contextLabels.push('Hafıza');
  if (context.some((item) => item.role === 'system' && /^\[(?:ÖZETLER|ESKİ SOHBET|İLGİLİ GEÇMİŞ)/.test(item.content))) contextLabels.push('Sohbet özeti');
  if (context.some((item) => item.role === 'user' || item.role === 'assistant')) contextLabels.push('Sohbet geçmişi');
  if (opts.researchContext) contextLabels.push('Seçili araştırma');
  opts.onContext?.([...new Set(contextLabels)]);

  const messages: ChatMessage[] = [
    { role: 'system', content: systemAddon(route) },
    ...context,
    ...(opts.researchContext ? [{ role: 'system' as const, content: researchContextMessage(opts.researchContext) }] : []),
    { role: 'user', content: opts.text },
  ];

  const t0 = Date.now();
  let actualModel: string = route.model;
  const text = await chatWithYanki(messages, {
    model: route.model,
    max_tokens: route.maxTokens,
    temperature: route.temperature,
    timeoutMs: route.kind === 'deep' ? 60_000 : 30_000,
    onDelta: opts.onDelta,
    signal: opts.signal,
    tag: opts.tag || route.kind,
    onModel: (model) => { actualModel = model; },
  });

  const inputChars = messages.map((m) => m.content).join(' ').length;
  return {
    text,
    route,
    ms: Date.now() - t0,
    cached: false,
    actualModel,
    contextLabels: [...new Set(contextLabels)],
    tokens: {
      input: Math.ceil(inputChars / 3.5),
      output: Math.ceil(text.length / 3.5),
    },
    ...(route.kind === 'web' ? {
      researchContext: {
        kind: 'research' as const,
        query: opts.text,
        result: text,
        sources: extractSources(text),
        timestamp: Date.now(),
      },
    } : opts.researchContext ? { researchContext: opts.researchContext } : {}),
  };
}
