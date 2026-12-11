import { contextKeywords, rankRelevantRecords } from '../lib/context-filter';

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
