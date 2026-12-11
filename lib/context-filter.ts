/** Pure relevance ranking for personal records; intentionally independent of RN/storage. */
export interface ContextRecord {
  id: string;
  type: string;
  title: string;
  body: string;
  updatedAt: number;
}

const STOP = new Set([
  've', 'ile', 'bir', 'bu', 'şu', 'o', 'ben', 'sen', 'biz', 'için', 'gibi', 'ama', 'de', 'da',
  'mi', 'mı', 'ne', 'nasıl', 'neden', 'çok', 'daha', 'en', 'var', 'yok', 'benim', 'bana',
  'not', 'notlar', 'notlarım', 'notlarımı', 'kayıt', 'kayıtlar', 'kayıtlarım', 'görev', 'görevler',
  'görevlerim', 'görevlerimi', 'iş', 'işler', 'işlerim', 'liste', 'listele', 'göster', 'gösterir',
  'hangi', 'bugün', 'bugun', 'bugünkü', 'şimdi', 'simdi', 'yaklaşan', 'yaklasan', 'planım', 'planim',
  'yapacağım', 'yapacagim', 'yapmam', 'yapmalıyım', 'yapmaliyim', 'öncelik',
  'task', 'tasks', 'note', 'notes', 'my', 'show', 'list', 'today', 'upcoming', 'reminder', 'reminders',
  'takiplerim', 'takiplerimi', 'ettiklerim', 'izlediklerim', 'gözlemlerim', 'konuları', 'ediyorum',
  'izliyorum', 'neler', 'listem', 'listeyi', 'durum', 'takip', 'izle', 'gözlem', 'gözlemle',
]);

export function contextKeywords(text: string): string[] {
  return [...new Set(
    text.toLocaleLowerCase('tr-TR')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2 && !STOP.has(word)),
  )].slice(0, 12);
}

export function rankRelevantRecords<T extends ContextRecord>(
  records: T[],
  query: string,
  options: { types?: string[]; limit?: number; includeRecentWhenNoKeywords?: boolean } = {},
): T[] {
  const allowed = options.types ? new Set(options.types) : null;
  const candidates = records.filter((record) => !allowed || allowed.has(record.type));
  const keywords = contextKeywords(query);
  const ranked = candidates.map((record) => {
    const title = record.title.toLocaleLowerCase('tr-TR');
    const body = record.body.toLocaleLowerCase('tr-TR');
    const score = keywords.reduce((sum, word) => sum + (title.includes(word) ? 3 : body.includes(word) ? 1 : 0), 0);
    return { record, score };
  });
  if (!keywords.length) {
    return options.includeRecentWhenNoKeywords
      ? ranked.sort((a, b) => b.record.updatedAt - a.record.updatedAt).slice(0, options.limit ?? 5).map(({ record }) => record)
      : [];
  }
  return ranked
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score || b.record.updatedAt - a.record.updatedAt)
    .slice(0, options.limit ?? 5)
    .map(({ record }) => record);
}
