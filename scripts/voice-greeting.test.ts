import { rotateVoiceGreeting } from '../lib/voice-greeting';

const greetings = ['Buradayım.', 'Yankı burada.', 'Dinliyorum.'];
let previous = '';
let count = 0;
for (let i = 0; i < 3; i++) {
  const result = rotateVoiceGreeting({ greetings, vocatives: ['Dostum'], count, lastGreeting: previous, lastVocative: '', random: () => 0 });
  if (!result.text || result.count !== count + 1) throw new Error('Karşılama sayacı veya metni hatalı');
  if (result.lastGreeting === previous) throw new Error('Ardışık karşılama tekrar etti');
  if (result.text.startsWith('Dostum,')) throw new Error('Hitap dört tetiklemeden önce eklendi');
  previous = result.lastGreeting;
  count = result.count;
}
const fourth = rotateVoiceGreeting({ greetings, vocatives: ['Dostum'], count, lastGreeting: previous, lastVocative: '', random: () => 0 });
if (!fourth.text.startsWith('Dostum, ')) throw new Error('Yaklaşık dört tetiklemede bir hitap eklenmedi');
if (fourth.lastGreeting === previous) throw new Error('Dördüncü tetiklemede ardışık tekrar oldu');

const noVocatives = rotateVoiceGreeting({ greetings, vocatives: [], count: 3, lastGreeting: previous, lastVocative: '', random: () => 0 });
if (noVocatives.text.startsWith('Dostum,')) throw new Error('Boş hitap listesi yok sayılmadı');

console.log('✓ yerel karşılama rotasyonu: tekrarsız komşu cümle, her dört tetiklemede opsiyonel hitap');
