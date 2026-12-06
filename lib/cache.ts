/**
 * Yankı — kısa ömürlü yanıt önbelleği
 * Aynı soru kısa süre içinde tekrar sorulursa API'ye hiç gitmez (0 istek, 0 token).
 * Sadece bağlamdan bağımsız niyetlerde kullanılır (web / deep / quick).
 */
import type { RouteDecision } from './router';

interface Entry {
  text: string;
  at: number;
  ttl: number;
  route: RouteDecision;
}

const store = new Map<string, Entry>();
const MAX_ENTRIES = 60;

const TTL: Record<string, number> = {
  web: 3 * 60 * 1000, // güncel veri: 3 dk
  deep: 30 * 60 * 1000, // analiz: 30 dk
  quick: 2 * 60 * 60 * 1000, // kısa bilgi: 2 saat
  code: 60 * 60 * 1000,
};

export function cacheKey(route: RouteDecision, text: string): string {
  const norm = text.toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  return `${route.kind}|${route.model}|${norm}`;
}

export function isCacheable(route: RouteDecision): boolean {
  return ['web', 'deep', 'quick', 'code'].includes(route.kind);
}

export function getCached(key: string): Entry | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > hit.ttl) {
    store.delete(key);
    return null;
  }
  return hit;
}

export function setCached(key: string, text: string, route: RouteDecision) {
  if (!isCacheable(route)) return;
  const ttl = TTL[route.kind] ?? 5 * 60 * 1000;
  store.set(key, { text, at: Date.now(), ttl, route });
  if (store.size > MAX_ENTRIES) {
    const oldest = [...store.entries()].sort((a, b) => a[1].at - b[1].at)[0];
    if (oldest) store.delete(oldest[0]);
  }
}

export function cacheStats() {
  return { size: store.size };
}
