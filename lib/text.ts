/** Metin yardımcıları: TTS için temizleme, kimlik üretimi. */

/** Markdown'ı sesli okumaya uygun düz metne çevirir. */
export function toSpeech(markdown: string, limit = 1600): string {
  // Technical-only responses and source lists are useful on screen, not in the ear.
  const trimmed = markdown.trim();
  if (/^[{[]/.test(trimmed)) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') return '';
    } catch { /* Ordinary prose can start with brackets. */ }
  }
  let inSources = false;
  const readableLines = markdown.split('\n').filter((line) => {
    if (/^\s{0,3}#{1,6}\s+/.test(line)) {
      inSources = /^\s{0,3}#{1,6}\s*(kaynak(?:lar)?|references|sources)\s*[:#]*\s*$/i.test(line);
      return !inSources;
    }
    if (/^\s*(?:\*\*)?(?:kaynaklar|sources|references)(?:\*\*)?\s*:\s*$/i.test(line)) {
      inSources = true;
      return false;
    }
    return !inSources;
  }).join('\n');
  let t = readableLines
    .replace(/```[\s\S]*?(?:```|$)/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[(?:\d+(?:\s*[,–-]\s*\d+)*|\^\w+)\]\([^)]+\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/[^\s<>]+|www\.[^\s<>]+/gi, ' ')
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/gi, ' ')
    .replace(/\[(?:\d+(?:\s*[,–-]\s*\d+)*|\^\w+)\]/g, '')
    .replace(/[*_#>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .trim();
  // Don't vocalize punctuation-only, source-only or machine-output fragments.
  if (!/[\p{L}\p{N}]/u.test(t)) return '';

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
