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

