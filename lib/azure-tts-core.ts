/** Pure helpers shared by Azure Speech TTS and its Node-only tests. */
export const AZURE_TTS_VOICES = [
  { id: 'tr-TR-AhmetNeural', label: 'Ahmet · Türkçe erkek sesi' },
  { id: 'tr-TR-EmelNeural', label: 'Emel · Türkçe kadın sesi' },
] as const;

export const DEFAULT_AZURE_TTS_VOICE = AZURE_TTS_VOICES[0].id;

export function azureTtsEndpoint(region: string): string {
  const normalized = region.trim().toLowerCase();
  if (!/^[a-z0-9-]{2,32}$/.test(normalized)) {
    throw new Error('Azure bölgesini kontrol et (ör. eastus, westeurope).');
  }
  return `https://${normalized}.tts.speech.microsoft.com/cognitiveservices/v1`;
}

export function escapeXmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildAzureSsml(
  text: string,
  voice: string,
  options: { rate?: number; pitch?: number } = {},
): string {
  const selected = AZURE_TTS_VOICES.some((item) => item.id === voice)
    ? voice
    : DEFAULT_AZURE_TTS_VOICE;
  const rate = Math.round(Math.max(0.5, Math.min(1.5, options.rate ?? 0.97)) * 100);
  const pitchPct = Math.round((Math.max(0.6, Math.min(1.4, options.pitch ?? 1)) - 1) * 100);
  const pitch = `${pitchPct > 0 ? '+' : ''}${pitchPct}%`;
  return `<speak version="1.0" xml:lang="tr-TR"><voice name="${selected}"><prosody rate="${rate}%" pitch="${pitch}">${escapeXmlText(text)}</prosody></voice></speak>`;
}

export function azureTtsError(status: number): string {
  if (status === 401 || status === 403) return 'Azure Speech anahtarı veya bölgesi kabul edilmedi. Ayarlar’daki bilgileri kontrol et.';
  if (status === 429) return 'Azure Speech kullanım sınırına ulaştı. Biraz bekle; bu yanıt yerel sesle okunacak.';
  if (status === 404) return 'Azure Speech bölgesi bulunamadı. Azure kaynağındaki bölge adını kontrol et.';
  if (status === 400) return 'Azure Speech isteği kabul edilmedi. Seçili Türkçe ses ve metin ayarlarını kontrol et.';
  if (status >= 500) return 'Azure Speech geçici olarak yanıt vermiyor.';
  return `Azure Speech isteği başarısız oldu (HTTP ${status}).`;
}
