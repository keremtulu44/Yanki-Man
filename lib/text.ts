/** Metin yardımcıları: TTS için temizleme, kimlik üretimi. */

const SOURCE_HEADING = /^\s{0,3}(?:#{1,6}\s*)?(?:\*\*)?(?:kaynak(?:lar|ça|ca)?|referans(?:lar)?|sources?|references?|citations?)(?:\*\*)?(?:\s*\(\d+\))?\s*:?\s*$/iu;
const SOURCE_INLINE = /^\s{0,3}(?:[-*•]\s*)?(?:\d+[.)]\s*)?(?:\*\*)?(?:kaynak(?:lar|ça|ca)?|referans(?:lar)?|sources?|references?|citations?)(?:\*\*)?\s*:\s*.+$/iu;
const TABLE_SEPARATOR = /^\s*\|?\s*:?-{3,}:?\s*(?:\|\s*:?-{3,}:?\s*)+\|?\s*$/u;

function sourceOnlyLine(line: string): boolean {
  const value = line.trim().replace(/^(?:[-*•]|\d+[.)])\s*/u, '').trim();
  if (/^(?:https?:\/\/|www\.)\S+$/iu.test(value)) return true;
  if (/^\[[^\]]+\]\(https?:\/\/[^)]+\)[.!?]?$/.test(value)) return true;
  if (/^\[[^\]]+\]\s*[-:–]\s*https?:\/\//iu.test(value)) return true;
  return false;
}

function readableLines(markdown: string): string {
  let inSources = false;
  let inTable = false;
  const lines: string[] = [];
  for (const raw of markdown.split('\n')) {
    const line = raw.trim();
    if (TABLE_SEPARATOR.test(line)) { inTable = true; continue; }
    if (inTable) {
      if (line.includes('|')) continue;
      inTable = false;
    }
    if (/^\s{0,3}#{1,6}\s+/.test(raw)) {
      if (SOURCE_HEADING.test(line)) { inSources = true; continue; }
      inSources = false;
      lines.push(line.replace(/^\s{0,3}#{1,6}\s+/, ''));
      continue;
    }
    if (SOURCE_HEADING.test(line)) { inSources = true; continue; }
    if (SOURCE_INLINE.test(line) || sourceOnlyLine(line)) continue;
    if (inSources) {
      if (!line) continue;
      if (/^(?:[-*•]|\d+[.)]|\[[^\]]+\])/.test(line)) continue;
      inSources = false;
    }
    if (line.includes('|') && /^\s*\|/.test(line)) continue;
    lines.push(line);
  }
  return lines.join('\n');
}

function spokenSymbols(text: string): string {
  return text
    .replace(/°\s*C\b/giu, ' santigrat derece')
    .replace(/°\s*F\b/giu, ' Fahrenheit derece')
    .replace(/%\s*(\d+(?:[.,]\d+)?)/gu, 'yüzde $1')
    .replace(/(\d+(?:[.,]\d+)?)\s*%/gu, 'yüzde $1')
    .replace(/₺\s*(\d+(?:[.,]\d+)?)/gu, '$1 lira')
    .replace(/(\d+(?:[.,]\d+)?)\s*₺/gu, '$1 lira')
    .replace(/(\d+(?:[.,]\d+)?)\s*TL\b/giu, '$1 lira')
    .replace(/\$\s*(\d+(?:[.,]\d+)?)/gu, '$1 dolar')
    .replace(/(\d+(?:[.,]\d+)?)\s*USD\b/giu, '$1 dolar')
    .replace(/€\s*(\d+(?:[.,]\d+)?)/gu, '$1 euro')
    .replace(/(\d+(?:[.,]\d+)?)\s*EUR\b/giu, '$1 euro')
    .replace(/(\d)\s*[×*]\s*(\d)/gu, '$1 çarpı $2')
    .replace(/(\d)\s*÷\s*(\d)/gu, '$1 bölü $2')
    .replace(/(\d)\s+\/\s+(\d)/gu, '$1 bölü $2')
    .replace(/(\d)\s*\+\s*(\d)/gu, '$1 artı $2')
    .replace(/(\d)\s+-\s+(\d)/gu, '$1 eksi $2')
    .replace(/(\d)\s*=\s*(\d)/gu, '$1 eşittir $2');
}

/** Markdown to spoken prose; source lists, URLs, tables and machine output stay on screen. */
export function toSpeech(markdown: string, limit = 1600): string {
  const trimmed = markdown.trim();
  if (/^(?:\{|\[)/u.test(trimmed)) {
    try {
      const parsed = JSON.parse(trimmed);
      if (parsed && typeof parsed === 'object') return '';
    } catch { /* Ordinary prose can start with brackets. */ }
  }
  let text = readableLines(trimmed.replace(/```[\s\S]*?(?:```|$)/g, ' ').replace(/<!--[\s\S]*?-->/g, ' '));
  text = text.replace(/\b(?:kaynak(?:lar|ça|ca)?|referans(?:lar)?|sources?|references?|citations?)\s*:\s*(?:https?:\/\/[^\s<>]+|www\.[^\s<>]+|\[[^\]]+\]\([^)]+\))/giu, '');
  text = spokenSymbols(text)
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, (_match, label: string) => {
      const value = label.trim();
      return /^(?:\d+(?:\s*[,–-]\s*\d+)*|\^\w+|https?:\/\/|www\.|kaynak|source)$/iu.test(value) ? '' : value;
    })
    .replace(/\(\s*(?:https?:\/\/|www\.)[^\s<>"']+\s*\)/giu, (match) => {
      const punctuation = match.match(/[.!?]+\)?$/u)?.[0]?.replace(/\)/g, '') ?? '';
      return punctuation ? `${punctuation} ` : ' ';
    })
    .replace(/https?:\/\/[^\s<>"']+|www\.[^\s<>"']+/giu, (match) => {
      const punctuation = match.match(/[.!?]+$/u)?.[0] ?? '';
      return punctuation ? `${punctuation} ` : ' ';
    })
    .replace(/\b[\w.+-]+@[\w.-]+\.[a-z]{2,}\b/giu, ' ')
    .replace(/\[(?:\d+(?:\s*[,–-]\s*\d+)*|\^\w+|kaynak|source)\]|【\d+(?:\s*[,–-]\s*\d+)*】/giu, '')
    .replace(/<\/?[a-z][^>]*>/giu, '')
    .replace(/[*_#>~]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;!?])/g, '$1')
    .trim();
  if (!/[\p{L}\p{N}]/u.test(text)) return '';

  if (text.length > limit) {
    const cut = text.slice(0, limit);
    const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
    const lastSpace = cut.lastIndexOf(' ');
    const end = lastStop > limit * 0.6 ? lastStop + 1 : lastSpace > limit * 0.75 ? lastSpace : limit;
    text = text.slice(0, end).trim().replace(/[,:;]$/u, '') + ' Devamı ekranda.';
  }
  return text;
}

/** Auto and manual replay share one filter; voice sessions get a brief first pass. */
export function speechForReply(text: string, research = false, concise = false): string {
  const spoken = toSpeech(text, concise ? 460 : research ? 700 : 1600);
  return concise ? spoken.replace(/Devamı ekranda\.$/u, 'İstersen devamını anlatayım.') : spoken;
}

export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Önizleme metninde çıplak URL'leri yalnız alan adına indirger. */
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
