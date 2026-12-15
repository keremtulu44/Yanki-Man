import assert from 'node:assert/strict';
import { isReminderCreateIntent } from '../lib/reminder-time';
import { parseWatchCommand } from '../lib/watch-command';
import { speechForReply, toSpeech } from '../lib/text';

for (const text of ['bugün 18:00 hatırlatıcılarımı göster', 'yarın 09:00 hatırlatıcılarım var mı?', '10 dakika sonra ne yapacağım?', 'yarın 09:00 bana hatırlatma', 'yarın 09:00 hatırlatıcı kurma']) {
  assert.equal(isReminderCreateIntent(text), false, `read must not create reminder: ${text}`);
}
for (const text of ['10 dakika sonra ilacımı hatırlat', 'yarın 14:30 doktor için hatırlatıcı kur', '30 dk sonra çay']) {
  assert.equal(isReminderCreateIntent(text), true, `create request: ${text}`);
}
for (const text of ['takip ettiğim konularda ne değişti', 'izlediğim konuları listele']) {
  assert.equal(parseWatchCommand(text), null, `read must not create watch: ${text}`);
}
assert.equal(parseWatchCommand('doları takip et')?.query, 'doları');
assert.equal(parseWatchCommand('hava durumunu izle')?.query, 'hava durumunu');
assert.equal(toSpeech('https://example.com/one'), '');
assert.equal(toSpeech('{"action":"record.list","params":{}}'), '');
assert.equal(toSpeech('```js\nalert(1)\n```'), '');
assert.equal(toSpeech('Fiyat yükseldi. [1](https://example.com)\n\n## Kaynaklar\nhttps://example.com'), 'Fiyat yükseldi.');
assert.equal(toSpeech('Özet için [rapora](https://example.com) bak.'), 'Özet için rapora bak.');
assert.match(toSpeech('A'.repeat(1800)), /Devamı ekranda\.$/);
assert.match(speechForReply('Başlangıç. ' + 'Uzun açıklama. '.repeat(100), false, true), /İstersen devamını anlatayım\.$/);
assert.doesNotMatch(speechForReply('Başlangıç. ' + 'Uzun açıklama. '.repeat(100), false, true), /Devamı ekranda\.$/);
console.log('✓ Okuma komutları yazmaya dönüşmez; ses filtresi kaynak ve teknik çıktıyı okumaz');
