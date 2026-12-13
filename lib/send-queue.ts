/**
 * Yankı — sıraya alınan mesajların ses kökeni ve gönderim sınırı.
 *
 * Kuyruk, kullanıcının nereden konuştuğunu korur; fakat kuyruktan çıkarılan
 * bir sesli istek yeni bir canlı mikrofon turu BAŞLATMAZ. Meşgulken ses oturumu
 * iptal edilmiştir, bu nedenle `fromVoice` daima false kalır. `origin` yalnızca
 * isteğin kaynağını taşır; bu iki kavramı birbirine karıştırmamak için ayrıdır.
 */
import type { ResearchContextSnapshot } from './assistant-context';

export type SendOrigin = 'typed' | 'voice';

export interface QueuedSend {
  text: string;
  origin: SendOrigin;
  researchContext?: ResearchContextSnapshot;
}

export type SendHandler = (
  text: string,
  fromVoice: boolean,
  origin: SendOrigin,
  researchContext?: ResearchContextSnapshot
) => Promise<void>;

/** Kuyruğa girecek metni ve kaynağını birlikte sakla. */
export function createQueuedSend(text: string, origin: SendOrigin, researchContext?: ResearchContextSnapshot): QueuedSend {
  return { text: text.trim(), origin, ...(researchContext ? { researchContext } : {}) };
}

/** Kuyruk metinlerini mevcut Composer arayüzünün beklediği biçime çevir. */
export function queuedSendTexts(queue: readonly QueuedSend[]): string[] {
  return queue.map((item) => item.text);
}

/**
 * Üretim kuyruğunun gönderim kapısı. Kaynak korunur, ancak iptal edilmiş ses
 * oturumuna bağlanmamak için `fromVoice=false` gönderilir.
 */
export function dispatchQueuedSend(item: QueuedSend, send: SendHandler): Promise<void> {
  return send(item.text, false, item.origin, item.researchContext);
}
