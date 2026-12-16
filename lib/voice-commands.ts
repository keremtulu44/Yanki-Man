/** Small, explicit voice-session controls. Intentionally exact-match only. */
export type VoiceControl = 'conversation-on' | 'conversation-off' | 'repeat' | 'shorten' | null;
export type VoiceConfirmation = 'confirm' | 'reject' | null;

/** Exact confirmation tokens are accepted only while a matching prompt is pending. */
export function classifyVoiceConfirmation(text: string): VoiceConfirmation {
  const value = normalize(text);
  if (['evet', 'onayla', 'kur', 'uygula'].includes(value)) return 'confirm';
  if (['iptal', 'vazgeç', 'vazgec', 'hayır', 'hayir'].includes(value)) return 'reject';
  return null;
}

function normalize(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/[.,!?;:'\"“”‘’]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CONVERSATION_ON = new Set([
  'sohbet modunu aç', 'sohbet modunu ac',
  'sohbeti aç', 'sohbeti ac',
  'biraz sohbet edelim', 'sohbet edelim',
  'biraz konuşalım', 'biraz konusalim',
  'benimle sohbet et',
]);

const CONVERSATION_OFF = new Set([
  'sohbet modunu kapat', 'sohbeti kapat', 'sohbeti bitir',
  'oturumu kapat', 'dinlemeyi kapat', 'dinlemeyi bitir',
  'mikrofonu kapat', 'tamam', 'tamamdır', 'tamamdir', 'bitti',
  'şimdilik yeter', 'simdilik yeter', 'yeterli teşekkürler',
]);

const REPEAT = new Set([
  'tekrarla', 'tekrar et', 'bir daha söyle', 'bir daha soyle',
  'son cevabı tekrar et', 'son cevabi tekrar et', 'ne dedin',
]);

const SHORTEN = new Set([
  'daha kısa', 'daha kisa', 'daha kısa söyle', 'daha kisa soyle',
  'kısa anlat', 'kisa anlat', 'kısalt', 'kisalt', 'özetle', 'ozetle',
]);

/**
 * Only whole, unambiguous phrases are treated as local controls. This avoids
 * swallowing ordinary conversation such as "sohbet modunu neden seviyorum?".
 */
export function classifyVoiceControl(text: string): VoiceControl {
  const value = normalize(text);
  if (!value) return null;
  if (CONVERSATION_ON.has(value)) return 'conversation-on';
  if (CONVERSATION_OFF.has(value)) return 'conversation-off';
  if (REPEAT.has(value)) return 'repeat';
  if (SHORTEN.has(value)) return 'shorten';
  return null;
}

/** Only act on a recognizer confidence when the platform actually supplies one. */
export function needsVoiceRepeat(confidence: unknown, threshold = 0.35): boolean {
  return typeof confidence === 'number' && Number.isFinite(confidence) && confidence >= 0 && confidence < threshold;
}

/** Keep the opening of a long answer intact and offer the rest on request. */
export function conciseSpokenAnswer(text: string, maxChars = 460): string {
  const value = text.trim();
  if (value.length <= maxChars) return value;
  const head = value.slice(0, maxChars);
  const sentenceEnd = Math.max(head.lastIndexOf('. '), head.lastIndexOf('? '), head.lastIndexOf('! '));
  const boundary = sentenceEnd >= maxChars * 0.45 ? sentenceEnd + 1 : head.lastIndexOf(' ');
  const excerpt = head.slice(0, boundary > 0 ? boundary : maxChars).trim().replace(/[,:;–-]+$/u, '');
  return excerpt ? `${excerpt} İstersen devamını anlatayım.` : value.slice(0, maxChars).trim();
}
