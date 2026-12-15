/** Yankı smart chat: deterministic route → bounded context → one API request. */
import { ChatMessage, chatWithYanki, isApiReady } from './apiwrapper';
import { buildSmartContext } from './memory';
import { getChatHistory } from './storage';
import { resolveModel, systemAddon, RouteDecision } from './router';
import { ResearchContextSnapshot, researchContextMessage } from './assistant-context';
import { extractSources } from './research-map';
import { isExplicitWebRequest, isLiveDataRequest, isResearchDetailRequest, isWeatherRequest, weatherLocationMentioned, webFailureMessage, webResponseIssue, webSearchQuery } from './web-intent';
import { localFactAnswer, localFactIntent } from './local-facts';

export interface AskSmartOptions {
  text: string;
  /** 'auto' | 'fast' | 'fleet' | 'deep' | 'web' */
  selectedModel: string;
  previousModel?: string;
  previousAssistantText?: string;
  currentMessageId?: string;
  researchContext?: ResearchContextSnapshot;
  /** Fixed city preference; never GPS or an inferred location. */
  weatherLocation?: string;
  /** Testable clock; production defaults to Date.now(). */
  now?: number;
  onDelta?: (chunk: string, full: string) => void;
  onRoute?: (route: RouteDecision) => void;
  onContext?: (labels: string[]) => void;
  signal?: AbortSignal;
  tag?: string;
  /** Short spoken-first answer policy for an active voice turn; screen text stays complete. */
  conciseVoice?: boolean;
}

export interface AskSmartResult {
  text: string;
  route: RouteDecision;
  ms: number;
  cached: boolean;
  contextLabels: string[];
  actualModel: string;
  tokens: { input: number; output: number };
  researchContext?: ResearchContextSnapshot;
}

const pronounTopic = /^(?:bunu|onu|şunu|sunu|bu konuyu|o konuyu|bu konuyu da|bunu da|onu da)[.!?]*$/iu;

function previousTopic(history: readonly { id?: string; role: string; content: string }[], currentMessageId?: string): string {
  const previous = history.filter((item) => item.role === 'user' && item.id !== currentMessageId).at(-1);
  return previous?.content?.trim() || '';
}

export async function askYankiSmart(opts: AskSmartOptions): Promise<AskSmartResult> {
  const started = Date.now();
  const previous = opts.previousAssistantText?.trim() || '';
  const weatherReply = /Hangi şehir için hava durumunu araştırayım/u.test(previous) && weatherLocationMentioned(opts.text) && !isExplicitWebRequest(opts.text);
  const topicReply = /(?:Neyi|Hangi konuyu) araştırmamı istersin/u.test(previous) && !isExplicitWebRequest(opts.text) && !localFactIntent(opts.text) && !/^(?:iptal|vazgeç|vazgec|hayır|hayir)$/iu.test(opts.text.trim());
  const effectiveText = weatherReply ? `Hava durumu ${opts.text}` : topicReply ? `Araştır ${opts.text}` : opts.text;
  const explicitSearch = isExplicitWebRequest(effectiveText);
  const detail = !!opts.researchContext && isResearchDetailRequest(effectiveText) && !explicitSearch;
  const fresh = isLiveDataRequest(effectiveText) && !detail;
  const contextSnapshot = opts.researchContext && !explicitSearch && !fresh ? opts.researchContext : undefined;
  const selectedModel = detail || (contextSnapshot && opts.selectedModel === 'web') ? 'fleet' : opts.selectedModel;
  let route = resolveModel(selectedModel, effectiveText, detail ? 'web' : opts.previousModel);

  const local = route.kind === 'local' ? localFactAnswer(effectiveText, opts.now ?? Date.now()) : null;
  if (local) {
    opts.onRoute?.(route);
    opts.onContext?.([]);
    return { text: local, route, ms: Date.now() - started, cached: false, actualModel: 'local', contextLabels: [], tokens: { input: 0, output: 0 } };
  }

  let topic = route.kind === 'web' ? webSearchQuery(effectiveText, opts.weatherLocation) : '';
  if (route.kind === 'web' && isWeatherRequest(effectiveText) && !weatherLocationMentioned(effectiveText) && !opts.weatherLocation?.trim()) {
    route = { ...route, needsFreshData: false, offerDetail: false, label: 'Hava · şehir gerekli', reason: 'Şehir belirtilmedi; web isteği gönderilmedi' };
    opts.onRoute?.(route);
    opts.onContext?.([]);
    const text = 'Hangi şehir için hava durumunu araştırayım?';
    return { text, route, ms: Date.now() - started, cached: false, actualModel: 'local', contextLabels: [], tokens: { input: 0, output: 0 } };
  }
  if (route.kind === 'web' && explicitSearch && !topic) {
    route = { ...route, needsFreshData: false, offerDetail: false, label: 'Araştırma · konu gerekli', reason: 'Araştırma konusu belirtilmedi; web isteği gönderilmedi' };
    opts.onRoute?.(route);
    opts.onContext?.([]);
    const text = 'Neyi araştırmamı istersin?';
    return { text, route, ms: Date.now() - started, cached: false, actualModel: 'local', contextLabels: [], tokens: { input: 0, output: 0 } };
  }

  opts.onRoute?.(route);
  const all = await getChatHistory(200);
  if (route.kind === 'web' && pronounTopic.test(topic)) {
    const previous = previousTopic(all, opts.currentMessageId);
    if (previous) topic = webSearchQuery(previous, opts.weatherLocation) || previous;
    else {
      route = { ...route, needsFreshData: false, offerDetail: false, label: 'Araştırma · konu gerekli', reason: 'Önceki konu bulunamadı; web isteği gönderilmedi' };
      opts.onRoute?.(route);
      opts.onContext?.([]);
      const text = 'Hangi konuyu araştırmamı istersin?';
      return { text, route, ms: Date.now() - started, cached: false, actualModel: 'local', contextLabels: [], tokens: { input: 0, output: 0 } };
    }
  }

  if (!isApiReady()) {
    throw new Error(route.kind === 'web'
      ? 'Web araştırması için API bağlantısı gerekli. Ayarlar → API bölümünden adres ve anahtarı kontrol et.'
      : 'API yapılandırılmamış. Ayarlar → API anahtarı bölümünü doldur.');
  }

  // Fresh web requests must not inherit a prior refusal or unrelated personal chat.
  // A selected research snapshot is the only context for detail turns.
  const context = route.kind === 'web' || contextSnapshot ? [] : await buildSmartContext(effectiveText, all, {
    light: route.kind === 'quick', keepRecent: route.historyLimit, currentMessageId: opts.currentMessageId,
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
  if (contextSnapshot) contextLabels.push('Seçili araştırma');
  opts.onContext?.([...new Set(contextLabels)]);

  const messages: ChatMessage[] = [
    { role: 'system', content: systemAddon(route) },
    ...context,
    ...(opts.conciseVoice ? [{ role: 'system' as const, content: 'Bu istek kulaklıktan dinlenecek. Önce 2–3 kısa, doğal Türkçe cümleyle en önemli yanıtı ver; önemli güvenlik/kanıt uyarılarını atlama. Kaynak listelerini sesli okuma. Gerçekten gerekliyse ayrıntıyı sonradan açabileceğimi belirt; her yanıta zorunlu bir soru ekleme.' }] : []),
    ...(contextSnapshot ? [{ role: 'system' as const, content: researchContextMessage(contextSnapshot) }] : []),
    { role: 'user', content: route.kind === 'web' ? topic : effectiveText },
  ];

  let actualModel: string = route.model;
  let text: string;
  try {
    text = await chatWithYanki(messages, {
      model: route.model,
      max_tokens: route.maxTokens,
      temperature: route.temperature,
      timeoutMs: route.kind === 'deep' ? 60_000 : 30_000,
      stream: route.kind !== 'web',
      onDelta: opts.onDelta,
      signal: opts.signal,
      tag: route.kind === 'web' ? 'chat-web' : opts.tag || route.kind,
      onModel: (model) => { actualModel = model; },
    });
  } catch (error) {
    if (route.kind !== 'web') throw error;
    const message = error instanceof Error ? error.message : String(error);
    if (message.startsWith('Web araştırması')) throw error;
    throw new Error(`Web araştırması tamamlanamadı: ${message}`);
  }

  if (route.kind === 'web') {
    const issue = webResponseIssue(text, isLiveDataRequest(effectiveText));
    if (issue) throw new Error(webFailureMessage(issue));
    if (!extractSources(text).length) text += '\n\n_Kaynak bağlantısı alınamadı; bu yanıt bağımsız doğrulanmadı._';
  }

  const inputChars = messages.map((message) => message.content).join(' ').length;
  return {
    text,
    route,
    ms: Date.now() - started,
    cached: false,
    actualModel,
    contextLabels: [...new Set(contextLabels)],
    tokens: { input: Math.ceil(inputChars / 3.5), output: Math.ceil(text.length / 3.5) },
    ...(route.kind === 'web' ? {
      researchContext: { kind: 'research' as const, query: effectiveText, result: text, sources: extractSources(text), timestamp: opts.now ?? Date.now() },
    } : contextSnapshot ? { researchContext: contextSnapshot } : {}),
  };
}
