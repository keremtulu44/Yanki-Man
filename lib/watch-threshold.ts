import type { WatchThreshold } from './types';

export interface NumericObservation {
  value: number;
  unit: string;
  timestamp: number;
  sourceUrl: string;
  summary: string;
}

export function parseNumericObservation(raw: string): NumericObservation | null {
  let value: any;
  try { value = JSON.parse(raw); } catch { return null; }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const keys = Object.keys(value);
  if (keys.some((key) => !['value', 'unit', 'timestamp', 'sourceUrl', 'summary'].includes(key))) return null;
  const numericValue = typeof value.value === 'number' ? value.value : Number.NaN;
  const timestamp = typeof value.timestamp === 'number'
    ? value.timestamp
    : typeof value.timestamp === 'string' ? Date.parse(value.timestamp) : Number.NaN;
  let url: URL;
  try { url = new URL(String(value.sourceUrl ?? '')); } catch { return null; }
  if (!Number.isFinite(numericValue) || !Number.isFinite(timestamp) || timestamp <= 0 || !Number.isFinite(new Date(timestamp).getTime())) return null;
  if (typeof value.unit !== 'string' || !value.unit.trim() || value.unit.length > 16) return null;
  if (!['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.') || url.username || url.password || url.toString().length > 500) return null;
  if (typeof value.summary !== 'string' || !value.summary.trim()) return null;
  return {
    value: numericValue,
    unit: value.unit.trim().slice(0, 16),
    timestamp,
    sourceUrl: url.toString(),
    summary: value.summary.trim().slice(0, 240),
  };
}

export interface ThresholdEvaluation {
  triggered: boolean;
  delta: number | null;
  reason: 'baseline' | 'unit_mismatch' | 'unchanged' | 'below_threshold' | 'threshold_crossed';
}

/** Percent thresholds use relative change; °C thresholds use absolute degree change. */
export function evaluateWatchThreshold(
  baseline: number | null,
  current: number,
  measurementUnit: string,
  baselineUnit: string | null,
  threshold: Pick<WatchThreshold, 'value' | 'unit'>
): ThresholdEvaluation {
  if (!Number.isFinite(current) || !Number.isFinite(threshold.value) || threshold.value <= 0) {
    return { triggered: false, delta: null, reason: 'unchanged' };
  }
  if (threshold.unit === '°C' && !/^(?:°\s*c|c|celsius)$/i.test(measurementUnit.trim())) {
    return { triggered: false, delta: null, reason: 'unit_mismatch' };
  }
  if (baseline === null || !Number.isFinite(baseline)) return { triggered: false, delta: null, reason: 'baseline' };
  if (!baselineUnit || measurementUnit.trim().toLocaleLowerCase() !== baselineUnit.trim().toLocaleLowerCase()) {
    return { triggered: false, delta: null, reason: 'unit_mismatch' };
  }
  if (threshold.unit === '%' && baseline === 0) return { triggered: false, delta: null, reason: 'unit_mismatch' };
  const delta = threshold.unit === '%'
    ? ((current - baseline) / Math.abs(baseline)) * 100
    : current - baseline;
  if (Math.abs(delta) >= threshold.value) return { triggered: true, delta, reason: 'threshold_crossed' };
  if (delta === 0) return { triggered: false, delta, reason: 'unchanged' };
  return { triggered: false, delta, reason: 'below_threshold' };
}
