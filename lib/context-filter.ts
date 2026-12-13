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
  'hangi', 'bugün', 'bugun', 'bugünkü', 'yarın', 'yarin', 'yarınki', 'yarinki', 'şimdi', 'simdi', 'yaklaşan', 'yaklasan', 'planım', 'planim',
  'yapacağım', 'yapacagim', 'yapmam', 'yapmalıyım', 'yapmaliyim', 'öncelik',
  'task', 'tasks', 'note', 'notes', 'my', 'show', 'list', 'today', 'upcoming', 'reminder', 'reminders',
  'takiplerim', 'takiplerimi', 'ettiklerim', 'izlediklerim', 'gözlemlerim', 'konuları', 'ediyorum',
  'izliyorum', 'neler', 'listem', 'listeyi', 'durum', 'takip', 'izle', 'gözlem', 'gözlemle',
  'notlara', 'notları', 'notlarımı', 'notlarıma', 'notlarımda', 'notlarımdaki', 'notlarındaki',
  'kayitlara', 'kayıtlara', 'kayıtları', 'kayıtlarımı', 'görevlerime', 'görevleri',
  'bakar', 'bakabilir', 'bakabilir misin', 'bak', 'bakalım', 'bakalim', 'bakarmısın', 'misin', 'mısın',
  'incele', 'inceler', 'inceleyebilir', 'gözden', 'geçir', 'geçirir', 'söyle', 'söyler',
  'anlat', 'anlatır', 'özetle', 'özetler', 'hakkında', 'ilgili', 'lütfen', 'lutfen',
  'detaylandır', 'detaylandir', 'açıkla', 'açıklar', 'bunları', 'bunlar', 'bunlara', 'bunu', 'onu', 'onları', 'onlar', 'onlara',
  'hatırlatıcılarım', 'hatırlatıcılarımı', 'hatırlatıcıları', 'hatırlatıcılar', 'hatırlatıcı',
  'rutinlerim', 'rutinlerimi', 'rutinler', 'rutinleri', 'rutin', 'araştırmalarım', 'araştırmalarımı',
  'araştırmalar', 'araştırmaların', 'araştırma', 'sonuçları', 'sonuçlarım', 'sonucu',
  'hafızamda', 'hafızam', 'hakkımda', 'biliyorsun', 'benimle', 'ettim', 'yaptığım',
  'nelerdi', 'nelerim', 'neleri', 'nelerdir', 'hangileri', 'birlikte',
  'değerlendir', 'degerlendir', 'değerlendirir', 'yorumla', 'analiz', 'et', 'sonuçlarıma',
  'ettiğim', 'ettiğimde', 'yaptım', 'yaptıklarım', 'değişti', 'degisti', 'konularda',

]);

/** Diacritic-insensitive matching only; original data remains unchanged. */
export function normalizeContextText(text: string): string {
  return text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
}

export function contextKeywords(text: string): string[] {
  return [...new Set(
    text.toLocaleLowerCase('tr-TR')
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length > 2 && !STOP.has(word) && !/^(?:notlar|kayıtlar|kayitlar|görevler|gorevler|projeler|hatırlatıcılar|hatirlaticilar|rutinler|araştırmalar|arastirmalar|takipler)/u.test(word))
      .map(normalizeContextText),
  )].slice(0, 12);
}

/** Intent plan is shared by routing and context assembly. No personal data for general knowledge queries. */
export function personalDomains(text: string) {
  const q = text.toLocaleLowerCase('tr-TR');
  const ownedOrRequest = /(benim|bana|notlarım|notlarim|kayıtlarım|kayitlarim|görevlerim|gorevlerim|projelerim|hatırlatıcılarım|hatirlaticilarim|rutinlerim|takiplerim|takip ettiğim|takip ediyorum|neleri takip|araştırmalarım|arastirmalarim|araştırmam|hafızam|hatırlıyor musun|bakar mısın|bakabilir misin|incele|listele|göster|özetle|ne var|neler var)/i.test(q);
  const planning = /(bugün ne yap|yarın ne yap|bugün yapılacak|yarın yapılacak|planım|ajandam|önceliğim|önceliklerim|günlük işlerim|what should i do|my daily plan)/i.test(q);
  // Turkish noun suffixes attach directly to the stem (notlarıma, görevlerimi,
  // kayıtlarımda). Match category tokens by their stem instead of requiring a
  // word boundary after the bare noun. The request/ownership gate still keeps
  // generic questions such as "not almak neden önemli?" out of personal data.
  const words = normalizeContextText(q).split(/[^a-z0-9]+/u).filter(Boolean);
  const hasStem = (...stems: string[]) => words.some((word) => stems.some((stem) =>
    word === stem || word.startsWith(`${stem}lar`) || word.startsWith(`${stem}ler`) ||
    (stem === 'not' && /^(?:nota|notu|notum|notuma|notta|nottum|nottuma)/u.test(word))
  ));
  const note = ownedOrRequest && hasStem('not');
  const record = ownedOrRequest && hasStem('kayit');
  const task = (ownedOrRequest && (hasStem('gorev') || /(yapılacak|yapilacak|iş listesi|task)/i.test(q))) || planning;
  const project = ownedOrRequest && hasStem('proje');
  const backlog = ownedOrRequest && /(backlog|geliştirme listesi|gelistirme listesi)/i.test(q);
  const reminder = (ownedOrRequest && /(hatırlatıcı|hatirlatici|alarm|randevu|ajanda|takvim|reminder|appointment)/i.test(q)) || planning;
  const watch = ownedOrRequest && /(takip|izlediklerim|gözlem|gozlem|watchlist)/i.test(q);
  const routine = (ownedOrRequest && /(rutin|alışkanlık|aliskanlik|günlük akış|routine)/i.test(q)) || planning;
  const research = ownedOrRequest && /(araştırma|arastirma|research)/i.test(q);
  const memory = /(hafızam|hafizam|benim hakkımda ne|benimle ilgili ne|bana dair ne|beni hatırlıyor musun|beni hatirliyor musun)/i.test(q);
  return { note, record, task, project, backlog, reminder, watch, routine, research, memory };
}

export function hasPersonalDomain(text: string): boolean {
  return Object.values(personalDomains(text)).some(Boolean);
}

/** Follow only an unbroken, short chain of explicit anaphoric requests. */
export function personalContextQuery(input: string, previousUsers?: string | string[]): string {
  const isFollowUp = (text: string) => /^(?:peki\s+)?(?:bunlar[ıia]?|onlar[ıia]?|bunu|onu|detayland[ıi]r|biraz daha|daha detayl[ıi]|aç[ıi]kla)(?=$|[^\p{L}])/iu.test(text.trim());
  if (hasPersonalDomain(input) || !isFollowUp(input) || !previousUsers) return input;
  const users = Array.isArray(previousUsers) ? previousUsers.slice(-4) : [previousUsers];
  for (let i = users.length - 1; i >= 0; i--) {
    if (hasPersonalDomain(users[i])) return `${users[i]} ${input}`;
    if (!isFollowUp(users[i])) break;
  }
  return input;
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
    const title = normalizeContextText(record.title);
    const body = normalizeContextText(record.body);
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

/** Include each requested type when it has a relevant match, then fill by relevance. */
export function rankDiverseRecords<T extends ContextRecord>(
  records: T[], query: string, types: string[], limit: number,
): T[] {
  const ranked = rankRelevantRecords(records, query, { types, limit: records.length, includeRecentWhenNoKeywords: true });
  const selected: T[] = [];
  for (const type of types) {
    const hit = ranked.find((record) => record.type === type);
    if (hit && selected.length < limit) selected.push(hit);
  }
  for (const record of ranked) {
    if (selected.length >= limit) break;
    if (!selected.some((item) => item.id === record.id)) selected.push(record);
  }
  return selected;
}

/** Keep every requested category visible when one category has very long data. */
export function assemblePersonalContext(lines: string[], max: number): string | null {
  if (lines.length <= 2) return null;
  const header = lines.slice(0, 2).join('\n');
  const groups: string[][] = [];
  for (const line of lines.slice(2)) {
    if (line.startsWith('\n') || !groups.length) groups.push([]);
    groups[groups.length - 1].push(line.replace(/^\n/, ''));
  }
  const remaining = Math.max(0, max - header.length - groups.length);
  const share = Math.floor(remaining / groups.length);
  const marker = '\n[Bu bölüm uzunluk sınırında kesildi.]';
  const sections = groups.map((group) => {
    const text = group.join('\n');
    if (text.length <= share) return text;
    return share > marker.length ? text.slice(0, share - marker.length) + marker : text.slice(0, share);
  });
  return [header, ...sections].join('\n');
}
