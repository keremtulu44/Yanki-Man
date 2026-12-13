import { contextKeywords, rankRelevantRecords, personalDomains, hasPersonalDomain, personalContextQuery } from '../lib/context-filter';

const records = [
  { id: '1', type: 'note', title: 'Malatya gezisi', body: 'Hafta sonu kiraz bahçeleri ve hava durumuna bak.', updatedAt: 10 },
  { id: '2', type: 'task', title: 'Raporu gönder', body: 'Pazartesi finans ekibine ilet.', updatedAt: 30 },
  { id: '3', type: 'backlog', title: 'Market alışverişi', body: 'Süt al.', updatedAt: 40 },
  { id: '4', type: 'note', title: 'Market listesi', body: 'Süt ve kahve.', updatedAt: 20 },
];
const relevant = rankRelevantRecords(records, 'market notlarım', { types: ['note'], limit: 3 });
if (relevant.length !== 1 || relevant[0].id !== '4') throw new Error('keyword + type filtresi alakasız kaydı sızdırdı');
const tasks = rankRelevantRecords(records, 'görevlerimi listele', { types: ['task'], limit: 3, includeRecentWhenNoKeywords: true });
if (tasks.length !== 1 || tasks[0].id !== '2') throw new Error('genel görev sorgusu son görevleri seçmedi');
const empty = rankRelevantRecords(records, 'hava durumu', { types: ['task'], limit: 3 });
if (empty.length) throw new Error('eşleşmeyen sorguya alakasız kişisel kayıt eklendi');
if (contextKeywords('hangi konuları takip ediyorum?').length) throw new Error('genel takip sorgusu gereksiz anahtar kelime üretti');
console.log('✓ kişisel bağlam sıralama, tür filtreleri ve genel sorgu temizliği');

for (const q of ['notlara bakar mısın', 'notlarıma bakar mısın', 'notlarımı özetle', 'görevlerimi değerlendir', 'kayıtlarımı incele', 'bugün ne yapmalıyım', 'hatırlatıcılarımı göster', 'takip ettiğim konularda ne değişti', 'rutinlerimi listele', 'araştırmalarımı özetle', 'benim hakkımda ne biliyorsun']) {
  if (!hasPersonalDomain(q)) throw new Error(`kişisel niyet kaçırıldı: ${q}`);
}
for (const q of ['not almak neden önemli', 'hatırlatıcı nedir', 'borsada bugün ne oldu', 'rutin nedir', 'rutinler faydalı mı', 'hatırlatıcılar nasıl çalışır']) {
  if (hasPersonalDomain(q)) throw new Error(`alakasız soruya kişisel veri: ${q}`);
}
if (contextKeywords('notlara bakar mısın').length) throw new Error('genel not sorgusu konu sanıldı');
if (contextKeywords('takip ettiğim konularda ne değişti').length) throw new Error('genel takip sorgusu konu sanıldı');
if (!personalDomains('notlarım ve görevlerimi özetle').note || !personalDomains('notlarım ve görevlerimi özetle').task) throw new Error('birleşik niyet eksik');
if (personalContextQuery('bunları detaylandır', 'notlarımı özetle') !== 'notlarımı özetle bunları detaylandır') throw new Error('devam isteği bağlamı kayboldu');
if (personalContextQuery('bunları detaylandır', 'hava nasıl') !== 'bunları detaylandır') throw new Error('alakasız geçmiş devam isteğine katıldı');
console.log('✓ farklı kişisel alanlar, genel sorgular, gizlilik ve devam isteği');
if (rankRelevantRecords([{ id: 'kopru', type: 'note', title: 'Köprü', body: '', updatedAt: 1 }], 'kopru notlarım', { types: ['note'] })[0]?.id !== 'kopru') throw new Error('Türkçe aksansız arama eşleşmedi');
if (personalContextQuery('bunu açıkla', ['notlarımı özetle', 'bunları detaylandır']) !== 'notlarımı özetle bunu açıkla') throw new Error('zincirleme devam bağlamı kayboldu');
if (personalContextQuery('bunu açıkla', ['notlarımı özetle', 'hava nasıl']) !== 'bunu açıkla') throw new Error('konu değişiminden sonra kişisel bağlam taşındı');
