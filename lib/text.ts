/** Metin yardımcıları: TTS için temizleme, kimlik üretimi. */

/** Markdown'ı sesli okumaya uygun düz metne çevirir. */
export function toSpeech(markdown: string, limit = 1600): string {
  let t = markdown
    .replace(/```[\s\S]*?```/g, ' Kod bloğu ekranda. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/g, ' bağlantı ')
    .replace(/[*_#>]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (t.length > limit) {
    const cut = t.slice(0, limit);
    const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    t = (lastStop > limit * 0.6 ? cut.slice(0, lastStop + 1) : cut) + ' Devamı ekranda.';
  }
  return t;
}

export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Önizleme metninde çıplak URL'leri yalnız alan adına indirger.
 * Araştırma kartındaki "Web bulguları" duvarı böyle kırılır; tam bağlantı
 * zaten alttaki kaynak listesinde (dokununca açılır) durur.
 */
export function shortenUrls(text: string): string {
  return text
    .replace(/https?:\/\/(?:www\.)?([^/\s?#]+)/gi, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function shortTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
