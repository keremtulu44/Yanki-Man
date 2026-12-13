export function validateVoiceId(availableIds: string[], requested?: string | null): string | undefined {
  if (!requested) return undefined;
  return availableIds.includes(requested) ? requested : undefined;
}

export interface LocalTtsSettings {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
}

/**
 * Android TTS engines occasionally enumerate a voice successfully but then
 * reject that voice ID (or its explicit locale/options) when speaking. Retry
 * progressively with the engine-selected voice and finally its full defaults.
 */
export function getLocalTtsFallbackSettings(settings: LocalTtsSettings): LocalTtsSettings[] {
  const variants: LocalTtsSettings[] = [];
  if (settings.voice) variants.push({ ...settings, voice: undefined });
  variants.push({ language: undefined, pitch: 1, rate: 1, voice: undefined });
  return variants;
}
