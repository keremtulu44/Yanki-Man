import * as SecureStore from 'expo-secure-store';
import * as FileSystem from 'expo-file-system';
import {
  azureTtsEndpoint,
  buildAzureSsml,
  DEFAULT_AZURE_TTS_VOICE,
  azureTtsError,
} from './azure-tts-core';

export { AZURE_TTS_VOICES, DEFAULT_AZURE_TTS_VOICE } from './azure-tts-core';

const KEY_ID = 'yanki.azure.speech.key';
const REGION_ID = 'yanki.azure.speech.region';
const VOICE_ID = 'yanki.azure.speech.voice';

export interface AzureTtsConfig {
  key: string;
  region: string;
  voice: string;
}

let cachedConfig: AzureTtsConfig | null = null;

/** Azure credentials are never copied into preferences, SQLite, logs, or build config. */
export async function getAzureTtsConfig(): Promise<AzureTtsConfig> {
  if (cachedConfig) return { ...cachedConfig };
  try {
    const [key, region, voice] = await Promise.all([
      SecureStore.getItemAsync(KEY_ID),
      SecureStore.getItemAsync(REGION_ID),
      SecureStore.getItemAsync(VOICE_ID),
    ]);
    cachedConfig = {
      key: key?.trim() ?? '',
      region: region?.trim() ?? '',
      voice: voice || DEFAULT_AZURE_TTS_VOICE,
    };
  } catch {
    cachedConfig = { key: '', region: '', voice: DEFAULT_AZURE_TTS_VOICE };
  }
  return { ...cachedConfig };
}

export async function saveAzureTtsConfig(patch: Partial<AzureTtsConfig>): Promise<AzureTtsConfig> {
  const current = await getAzureTtsConfig();
  const next = {
    key: patch.key === undefined ? current.key : patch.key.trim(),
    region: patch.region === undefined ? current.region : patch.region.trim().toLowerCase(),
    voice: patch.voice || current.voice,
  };
  // SecureStore is the sole persistence layer for the key. No DB/plaintext fallback.
  if (next.key) await SecureStore.setItemAsync(KEY_ID, next.key);
  else await SecureStore.deleteItemAsync(KEY_ID);
  if (next.region) await SecureStore.setItemAsync(REGION_ID, next.region);
  else await SecureStore.deleteItemAsync(REGION_ID);
  await SecureStore.setItemAsync(VOICE_ID, next.voice);
  cachedConfig = next;
  return { ...next };
}

export async function clearAzureTtsKey(): Promise<AzureTtsConfig> {
  return saveAzureTtsConfig({ key: '' });
}

export function isAzureTtsConfigured(config: AzureTtsConfig): boolean {
  return !!(config.key && config.region);
}

let fileSequence = 0;
const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeBase64(bytes: Uint8Array): string {
  let output = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i];
    const hasB = i + 1 < bytes.length;
    const hasC = i + 2 < bytes.length;
    const b = hasB ? bytes[i + 1] : 0;
    const c = hasC ? bytes[i + 2] : 0;
    output += BASE64[a >> 2];
    output += BASE64[((a & 3) << 4) | (b >> 4)];
    output += hasB ? BASE64[((b & 15) << 2) | (c >> 6)] : '=';
    output += hasC ? BASE64[c & 63] : '=';
  }
  return output;
}

/** Azure returns raw MP3 bytes; write them to the app cache for expo-av playback. */
export async function synthesizeAzureSpeech(
  text: string,
  config: AzureTtsConfig,
  signal?: AbortSignal,
  prosody: { rate?: number; pitch?: number } = {},
): Promise<string> {
  if (!isAzureTtsConfigured(config)) throw new Error('Azure Speech anahtarı ve bölgesi Ayarlar’dan girilmeli.');
  const endpoint = azureTtsEndpoint(config.region);
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) throw new Error('Ses önbellek klasörüne erişilemiyor.');

  const controller = new AbortController();
  const abortFromCaller = () => controller.abort();
  signal?.addEventListener('abort', abortFromCaller);
  if (signal?.aborted) controller.abort();
  const timeout = setTimeout(() => controller.abort(), 25_000);
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Ocp-Apim-Subscription-Key': config.key,
        'Content-Type': 'application/ssml+xml',
        'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
        'User-Agent': 'Yanki-Android',
      },
      body: buildAzureSsml(text, config.voice, prosody),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(azureTtsError(response.status));
    const buffer = await response.arrayBuffer();
    if (!buffer.byteLength) throw new Error('Azure Speech boş ses dosyası döndürdü.');
    const uri = `${cacheDir}azure-tts-${Date.now()}-${++fileSequence}.mp3`;
    await FileSystem.writeAsStringAsync(uri, encodeBase64(new Uint8Array(buffer)), {
      encoding: FileSystem.EncodingType.Base64,
    });
    return uri;
  } catch (e: any) {
    if (controller.signal.aborted && !signal?.aborted) {
      throw new Error('Azure Speech yanıt vermedi (zaman aşımı).');
    }
    if (controller.signal.aborted) throw new Error('Azure Speech isteği durduruldu.');
    throw e;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abortFromCaller);
  }
}

export async function deleteAzureSpeechFile(uri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  } catch {}
}
