/** Optional native Android package selection; Expo Speech remains the iOS/legacy fallback. */
export interface NativeTtsEngine { name: string; label: string; priority: number }
export interface NativeTtsVoice {
  id: string; name: string; language: string; quality: string; networkStatus: 'local' | 'network' | 'unknown';
  engine?: string; engineLabel?: string; priority?: number;
}

function module(name: string): any | null {
  try {
    const rn = require('react-native');
    return rn.Platform?.OS === 'android' ? rn.NativeModules?.[name] ?? null : null;
  } catch { return null; }
}

export function nativeTtsAvailable(): boolean { return !!module('YankiTts'); }

export async function nativeTtsEngines(): Promise<NativeTtsEngine[]> {
  const bridge = module('YankiTts');
  if (!bridge?.getEngines) return [];
  try {
    const rows = await bridge.getEngines();
    return Array.isArray(rows) ? rows.filter((row: any) => typeof row?.name === 'string' && typeof row?.label === 'string') : [];
  } catch { return []; }
}

export async function nativeTtsVoices(): Promise<NativeTtsVoice[]> {
  const bridge = module('YankiTts');
  if (!bridge?.getVoices) return [];
  const rows = await bridge.getVoices();
  return Array.isArray(rows) ? rows.filter((row: any) => typeof row?.id === 'string' && typeof row?.language === 'string') : [];
}

export async function nativeTtsSpeak(text: string, options: { language?: string; pitch?: number; rate?: number; voice?: string; engine?: string; systemDefault?: boolean }): Promise<string> {
  const bridge = module('YankiTts');
  if (!bridge?.speak) throw new Error('Android TTS köprüsü yok.');
  return String(await bridge.speak(text, options));
}

export async function nativeTtsStop(): Promise<void> {
  const bridge = module('YankiTts');
  if (bridge?.stop) await bridge.stop();
}

/** Runtime API settings are copied only to Android Keystore-encrypted private storage. */
export async function syncBackgroundAiConfig(url: string, key: string, model = 'fast'): Promise<void> {
  const bridge = module('YankiReminderAi');
  if (!bridge?.setConfig) return;
  try { await bridge.setConfig(url, key, model); } catch { /* Local reminder fallback remains available. */ }
}
