/**
 * Yankı — kullanım ölçümü
 * Amaç: sağlayıcı kotaları görünmez olmasın. Her istek sayılır, günlük tahmin tutulur.
 * Not: token sayıları tahminidir (sağlayıcı yanıtındaki usage alanı ApiWrapper'da her zaman gelmez).
 */
import { saveUsageRow, getUsageSince, UsageRow } from './storage';

export interface UsageEvent {
  model: string;
  tag: string;
  ms: number;
  tokensIn: number;
  tokensOut: number;
  ok: boolean;
  streamed: boolean;
  /** Gerçek usage alanı geldiyse true (aksi halde tahmin) */
  measured?: boolean;
}

/** Türkçe metinde ~3.5 karakter/token ampirik ortalaması */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 3.5));
}

/** Belgelenen varsayım: 500 giriş + 1000 çıkış ≈ 1500 token/istek */
export const ASSUMED_TOKENS_PER_REQUEST = 1500;

let listeners = new Set<() => void>();
let recent: Array<UsageEvent & { at: number }> = [];

export function subscribeUsage(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function getRecentUsage() {
  return [...recent];
}

export function recordUsage(ev: UsageEvent) {
  const row = { ...ev, at: Date.now() };
  recent = [row, ...recent].slice(0, 40);
  listeners.forEach((cb) => cb());
  saveUsageRow({
    model: ev.model,
    tag: ev.tag,
    ms: ev.ms,
    tokensIn: ev.tokensIn,
    tokensOut: ev.tokensOut,
    ok: ev.ok ? 1 : 0,
    streamed: ev.streamed ? 1 : 0,
    at: row.at,
  }).catch(() => {});
}

export interface UsageSummary {
  requests: number;
  tokens: number;
  failed: number;
  lastMs: number | null;
  models: Record<string, number>;
}

function emptySummary(): UsageSummary {
  return { requests: 0, tokens: 0, failed: 0, lastMs: null, models: {} };
}

export function summarize(rows: UsageRow[]): UsageSummary {
  const s = emptySummary();
  // rows DESC
  for (const r of rows) {
    s.requests += 1;
    s.tokens += (r.tokensIn || 0) + (r.tokensOut || 0);
    if (!r.ok) s.failed += 1;
    if (s.lastMs == null && r.ok && r.ms > 0) s.lastMs = r.ms;
    s.models[r.model] = (s.models[r.model] || 0) + 1;
  }
  return s;
}

export async function getTodayUsage(): Promise<UsageSummary> {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const rows = await getUsageSince(start.getTime());
  if (rows.length === 0 && recent.length > 0) {
    // DB yazımı gecikmiş olabilir; bellekten tamamla
    const fallback = summarize(
      recent.map((r) => ({
        model: r.model,
        tag: r.tag,
        ms: r.ms,
        tokensIn: r.tokensIn,
        tokensOut: r.tokensOut,
        ok: r.ok ? 1 : 0,
        streamed: r.streamed ? 1 : 0,
        at: r.at,
      })) as UsageRow[]
    );
    return fallback;
  }
  return summarize(rows);
}

/** Günlük tahmini kapasite (dokümandaki 2 Groq hesabı × 200k varsayımı) */
export const DAILY_BUDGET_TOKENS = 400_000;

export function budgetRatio(tokens: number): number {
  return Math.max(0, Math.min(1, tokens / DAILY_BUDGET_TOKENS));
}
