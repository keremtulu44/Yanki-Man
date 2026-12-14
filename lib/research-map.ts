import { safeWebUrl } from './safe-link';
/**
 * Yankı — araştırma kaydı dönüşümü (SAF)
 *
 * Neden ayrı dosya: `lib/research.ts` içinde `getDriver()` (→ storage →
 * expo-sqlite) var. Bu saf dönüşümü orada tutmak Node testlerinde
 * `expo-sqlite` zincirini yüklemeye çalışıyor ve test derlenmiyordu.
 *
 * Burada DB, React, ağ YOK — yalnız dönüşüm. Bu yüzden gerçek testlerle
 * doğrulanabilir.
 */
import type { ResearchJob } from './types';

/**
 * Kalıcı `Job` kaydını ekranda gösterilecek `ResearchJob`'a çevirir.
 * SAF fonksiyon — DB/React yok, bu yüzden Node testinde doğrulanabilir.
 *
 * DÜRÜSTLÜK KURALI: sonucu olmayan bir iş için içerik UYDURULMAZ.
 * `uncertain` → "yarım kaldı, doğrulanamadı"; diğer → açık hata.
 */
export function researchJobFromPersisted(j: {
  id: string;
  kind: string;
  state: string;
  params?: string | null;
  result?: string | null;
  error?: string | null;
  createdAt: number;
  updatedAt?: number;
}): ResearchJob | null {
  if (j.kind !== 'research.query') return null;

  let query = '';
  try {
    const p = j.params ? JSON.parse(j.params) : null;
    query = typeof p?.query === 'string' ? p.query : '';
  } catch {
    query = '';
  }

  const result =
    j.state === 'done'
      ? j.result?.trim() || '(sonuç kaydedilmemiş)'
      : j.state === 'uncertain'
      ? 'Bu araştırma yarım kaldı (uygulama kapandı). Sonucu doğrulanamadı; otomatik tekrar denenmedi.'
      : `Araştırma tamamlanamadı: ${j.error || j.state}`;

  return {
    id: `persist-${j.id}`,
    query: query || 'araştırma',
    status: j.state === 'done' ? 'done' : 'error',
    result,
    sources: j.state === 'done' ? extractSources(result) : [],
    createdAt: j.createdAt,
    durationMs: j.updatedAt ? j.updatedAt - j.createdAt : undefined,
    persistentId: j.id,
  };
}


export interface ResearchCompletion {
  status: 'done' | 'error';
  ok: boolean;
  detail: string;
}

/** Shared completion rule: partial text is not a successful research run. */
export function researchCompletion(result: string, failures: string[] = []): ResearchCompletion {
  const errors = failures.map((failure) => failure.trim()).filter(Boolean);
  if (!result.trim() && !errors.length) errors.push('Araştırma sonucu boş.');
  return errors.length
    ? { status: 'error', ok: false, detail: errors.join('; ').slice(0, 500) }
    : { status: 'done', ok: true, detail: result.slice(0, 4000) };
}

export function extractSources(text:string):string[]{
  const candidates = text.match(/https?:\/\/[^\s<>"']+/gi) || [];
  const urls: string[] = [];
  for (const candidate of candidates) {
    const cleaned = candidate.replace(/[),.;!?\]}]+$/g, '');
    try {
      const canonical = safeWebUrl(cleaned);
      if (!canonical) continue;
      if (!urls.includes(canonical)) urls.push(canonical);
      if (urls.length >= 6) break;
    } catch { /* malformed source text is not a link */ }
  }
  return urls;
}

/** Extract only known citation fields; never treat arbitrary model prose as a tool. */
export function apiSourceLinks(data: unknown): string[] {
  const urls: string[] = [];
  const seen = new Set<unknown>();
  const add = (value: unknown) => {
    const url = safeWebUrl(value);
    if (url && !urls.includes(url) && urls.length < 6) urls.push(url);
  };
  const visit = (value: unknown) => {
    if (typeof value === 'string') { add(value); return; }
    if (!value || typeof value !== 'object' || seen.has(value) || urls.length >= 6) return;
    seen.add(value);
    if (Array.isArray(value)) { value.forEach(visit); return; }
    const obj = value as Record<string, unknown>;
    for (const key of ['url', 'link', 'href', 'source_url', 'sourceUrl']) add(obj[key]);
    if (typeof obj.source === 'string') add(obj.source);
    for (const key of ['citations', 'sources', 'references', 'results', 'search_results', 'web_results', 'annotations', 'url_citation', 'source', 'data', 'choices', 'message', 'delta']) {
      if (obj[key] && typeof obj[key] === 'object') visit(obj[key]);
    }
  };
  visit(data);
  return urls;
}

export function appendApiSources(text: string, data: unknown): string {
  const existing = extractSources(text);
  const sources = apiSourceLinks(data).filter((url) => !existing.includes(url));
  if (!sources.length) return text;
  return `${text.trim()}\n\n## Kaynaklar\n${sources.map((url) => `- ${url}`).join('\n')}`.trim();
}

/** Direct Exa-style results are accepted only when no OpenAI content exists. */
export function structuredWebText(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  const obj = data as Record<string, unknown>;
  const results = [obj.results, obj.search_results, obj.web_results, (obj.data as any)?.results].find(Array.isArray) as any[] | undefined;
  if (!results?.length) return '';
  return results.slice(0, 6).flatMap((item) => {
    if (!item || typeof item !== 'object') return [];
    const title = typeof item.title === 'string' ? item.title.trim() : '';
    const snippet = typeof item.text === 'string' ? item.text.trim() : typeof item.snippet === 'string' ? item.snippet.trim() : '';
    const url = safeWebUrl(item.url ?? item.link);
    if (!title && !snippet && !url) return [];
    return [`${title ? `${title}: ` : ''}${snippet.slice(0, 400)}${url ? `\n${url}` : ''}`.trim()];
  }).join('\n\n').slice(0, 4000);
}

