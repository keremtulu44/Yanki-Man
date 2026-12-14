/** Android supplies authoritative metadata; on other platforms we can only
 * infer explicit suffixes, not claim that every unknown voice is offline. */
export function voiceNetworkStatus(id: string, name: string, nativeValue?: unknown): 'local' | 'network' | 'unknown' {
  if (typeof nativeValue === 'boolean') return nativeValue ? 'network' : 'local';
  const value = `${id} ${name}`;
  if (/(?:^|[-_\s])(local|offline)(?:$|[-_\s])/i.test(value)) return 'local';
  if (/(?:^|[-_\s])(network|cloud|online)(?:$|[-_\s])/i.test(value)) return 'network';
  return 'unknown';
}

export function isNetworkVoice(id: string, name: string): boolean {
  return voiceNetworkStatus(id, name) === 'network';
}

export function validateVoiceId(availableIds: string[], requested?: string | null): string | undefined {
  if (!requested) return undefined;
  return availableIds.includes(requested) ? requested : undefined;
}

export interface LocalTtsSettings {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
  engine?: string;
  systemDefault?: boolean;
}

/**
 * Android TTS engines occasionally enumerate a voice successfully but then
 * reject that voice ID (or its explicit locale/options) when speaking. Retry
 * progressively with the engine-selected voice and finally its full defaults.
 */
export function getLocalTtsFallbackSettings(settings: LocalTtsSettings): LocalTtsSettings[] {
  const variants: LocalTtsSettings[] = [];
  if (settings.voice) variants.push({ ...settings, voice: undefined });
  variants.push({ language: undefined, pitch: 1, rate: 1, voice: undefined, ...(settings.systemDefault ? { systemDefault: true } : {}) });
  return variants;
}
