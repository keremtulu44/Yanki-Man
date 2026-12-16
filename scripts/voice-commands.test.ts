import assert from 'node:assert/strict';
import { classifyVoiceControl, classifyVoiceConfirmation, conciseSpokenAnswer, needsVoiceRepeat } from '../lib/voice-commands';

for (const phrase of ['sohbet modunu aç', 'Sohbeti aç!', 'biraz konuşalım', 'biraz sohbet edelim']) {
  assert.equal(classifyVoiceControl(phrase), 'conversation-on', phrase);
}
for (const phrase of ['sohbet modunu kapat', 'dinlemeyi bitir', 'şimdilik yeter', 'Tamam', 'tamamdır!', 'mikrofonu kapat']) {
  assert.equal(classifyVoiceControl(phrase), 'conversation-off', phrase);
}
for (const phrase of ['tekrarla', 'son cevabı tekrar et', 'ne dedin']) {
  assert.equal(classifyVoiceControl(phrase), 'repeat', phrase);
}
for (const phrase of ['daha kısa', 'kısa anlat', 'özetle']) {
  assert.equal(classifyVoiceControl(phrase), 'shorten', phrase);
}
for (const phrase of ['sohbet modunu neden seviyorum?', 'hatırlatıcı kur', 'evet ama bekle', 'tamam, hava durumuna bakalım']) {
  assert.equal(classifyVoiceControl(phrase), null, phrase);
}

assert.equal(classifyVoiceConfirmation('evet'), 'confirm');
assert.equal(classifyVoiceConfirmation('kur'), 'confirm');
assert.equal(classifyVoiceConfirmation('iptal'), 'reject');
assert.equal(classifyVoiceConfirmation('evet ama yarın'), null, 'belirsiz/çekinceli onay kabul edilmez');
assert.equal(classifyVoiceConfirmation('tamam'), null, 'genel sohbet sözü eylem onayı değildir');

assert.equal(needsVoiceRepeat(0.2), true, 'düşük güven varsa yeniden sor');
assert.equal(needsVoiceRepeat(0.7), false, 'yeterli güven varsa devam');
assert.equal(needsVoiceRepeat(-1), false, 'platform güven vermediyse tahmin etme');
assert.equal(needsVoiceRepeat(undefined), false, 'platform alanı yoksa eşik uygulama');

const long = 'İlk cümle kısa. İkinci cümle önemli. ' + 'Ayrıntılı devam. '.repeat(60);
const concise = conciseSpokenAnswer(long, 60);
assert.match(concise, /^İlk cümle kısa\. İkinci cümle önemli\./);
assert.match(concise, /İstersen devamını anlatayım\.$/);
assert.equal(conciseSpokenAnswer('Kısa cevap.'), 'Kısa cevap.');
console.log('✓ Sesli oturum komutları kesin eşleşir; kısa yanıt cümle sınırında kalır');
