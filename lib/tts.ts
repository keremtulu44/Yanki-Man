/**
 * Yankı — Ses Çıkışı (cihaz TTS'i, expo-speech)
 *
 * - Türkçe sesler arasından seçim (Ayarlar → Ses), örnek dinleme
 * - Uzun yanıtı cümlelere bölerek okuma → daha az monoton, daha az "robot"
 * - Derin varsayılan perde (0.9) ve hafif yavaş tempo
 */
import * as Speech from 'expo-speech';

export type TTSState = 'idle' | 'speaking' | 'paused';

let ttsState: TTSState = 'idle';
const listeners: Set<(state: TTSState) => void> = new Set();
let runToken = 0;

function notify(state: TTSState) {
  ttsState = state;
  listeners.forEach((cb) => cb(state));
}

export function addTTSListener(cb: (state: TTSState) => void) {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export function getTTSState() {
  return ttsState;
}

export interface VoiceOption {
  id: string;
  name: string;
  language: string;
  quality?: string;
  gender: 'erkek' | 'kadın' | 'bilinmiyor';
}

export interface SpeakOptions {
  language?: string;
  pitch?: number;
  rate?: number;
  voice?: string;
  /** Kullanıcının Ayarlar'da seçtiği ses kimliği */
  preferVoiceId?: string | null;
  onDone?: () => void;
  onStopped?: () => void;
  onError?: (err: string) => void;
}

const SAMPLE = 'Merhaba, ben Yankı. Güncel bilgileri takip ederim; önemli bir değişiklik olursa haber veririm.';

function guessGender(id: string, name: string): VoiceOption['gender'] {
  const s = `${id} ${name}`.toLowerCase();
  if (/(female|woman|kadın|kadin|zira|ayşe|ayse|filiz|yeliz)/.test(s)) return 'kadın';
  if (/(male|man|erkek|ahmet|mehmet|emre|burak|tolga|david|daniel)/.test(s)) return 'erkek';
  return 'bilinmiyor';
}

/** Cihazdaki Türkçe sesler — çevrimdışı olanlar önce gelir. */
export async function getTurkishVoices(): Promise<VoiceOption[]> {
  try {
    const voices = await Speech.getAvailableVoicesAsync();
    return voices
      .filter((v) => (v.language || '').toLowerCase().startsWith('tr'))
      .map((v) => ({
        id: v.identifier,
        name: v.name || v.identifier,
        language: v.language,
        quality: String((v as any).quality ?? ''),
        gender: guessGender(v.identifier, v.name || ''),
      }))
      .sort((a, b) => {
        const score = (v: VoiceOption) =>
          (v.gender === 'erkek' ? -2 : v.gender === 'kadın' ? -1 : 0) +
          (/enhanced|high/i.test(v.quality || '') ? -1 : 0) +
          (/network|cloud/i.test(v.id) ? 1 : 0);
        return score(a) - score(b);
      });
  } catch {
    return [];
  }
}

async function resolveVoiceId(prefer?: string | null): Promise<string | undefined> {
  const tr = await getTurkishVoices();
  if (prefer && tr.some((v) => v.id === prefer)) return prefer;
  return tr[0]?.id;
}

function chunkText(text: string): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= 170) return [clean];

  const parts = clean.match(/[^.!?…;:]+[.!?…;:]?/g) ?? [clean];
  const chunks: string[] = [];
  let buf = '';

  for (const raw of parts) {
    const piece = raw.trim();
    if (!piece) continue;
    if ((buf + ' ' + piece).trim().length > 190 && buf) {
      chunks.push(buf.trim());
      buf = piece;
    } else {
      buf = (buf + ' ' + piece).trim();
    }
  }
  if (buf.trim()) chunks.push(buf.trim());

  // Cümle yoksa düz kes
  if (chunks.length === 1 && chunks[0].length > 190) {
    const long = chunks.pop() as string;
    for (let i = 0; i < long.length; i += 180) chunks.push(long.slice(i, i + 180));
  }
  return chunks;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function speakChunk(text: string, opts: { language: string; pitch: number; rate: number; voice?: string }) {
  return new Promise<void>((resolve) => {
    Speech.speak(text, {
      language: opts.language,
      pitch: opts.pitch,
      rate: opts.rate,
      voice: opts.voice,
      onDone: () => resolve(),
      onStopped: () => resolve(),
      onError: () => resolve(),
    });
  });
}

export async function speak(text: string, opts: SpeakOptions = {}) {
  if (!text?.trim()) return;

  const token = ++runToken;
  try {
    await Speech.stop();
  } catch {}

  const rate = opts.rate ?? parseFloat(process.env.EXPO_PUBLIC_TTS_RATE || '0.98');
  const pitch = opts.pitch ?? parseFloat(process.env.EXPO_PUBLIC_TTS_PITCH || '0.9');
  const language = opts.language || 'tr-TR';
  const voiceId = opts.voice ?? (await resolveVoiceId(opts.preferVoiceId));

  const settings = {
    language,
    pitch: Math.max(0.5, Math.min(2, pitch)),
    rate: Math.max(0.5, Math.min(1.5, rate)),
    voice: voiceId,
  };

  notify('speaking');
  const chunks = chunkText(text);

  for (let i = 0; i < chunks.length; i++) {
    if (token !== runToken) return; // kullanıcı durdurdu
    await speakChunk(chunks[i], settings);
    if (token !== runToken) return;
    if (i < chunks.length - 1) await sleep(110);
  }

  notify('idle');
  opts.onDone?.();
}

/** Ayarlar → Ses: seçilen sesi tek cümleyle dinlet. */
export async function speakSample(voiceId?: string | null, pitch?: number) {
  await speak(SAMPLE, { preferVoiceId: voiceId, pitch, voice: voiceId || undefined });
}

export async function stopSpeaking() {
  runToken += 1;
  try {
    await Speech.stop();
  } catch {}
  notify('idle');
}

export async function isSpeakingAsync(): Promise<boolean> {
  try {
    return await Speech.isSpeakingAsync();
  } catch {
    return false;
  }
}

export async function getVoices() {
  try {
    return await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
}
