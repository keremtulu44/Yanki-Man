/** Split at sentences or word boundaries; even a single long sentence is bounded. */
export function chunkText(text: string, maxLen = 190): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const limit = Math.max(20, Math.floor(maxLen));
  const pieces = clean.match(/[^.!?…;:]+[.!?…;:]?/g) ?? [clean];
  const chunks: string[] = [];
  let pending = '';
  const flush = () => { if (pending) chunks.push(pending); pending = ''; };
  for (const piece of pieces) {
    for (const word of piece.trim().split(/\s+/)) {
      if (!word) continue;
      if (word.length > limit) {
        flush();
        for (let i = 0; i < word.length; i += limit) chunks.push(word.slice(i, i + limit));
      } else if ((pending ? pending.length + 1 : 0) + word.length > limit) {
        flush(); pending = word;
      } else {
        pending = pending ? `${pending} ${word}` : word;
      }
    }
  }
  flush();
  return chunks;
}
