/**
 * Yönlendirici davranış testleri — `npm run test:router`
 * Amaç: "yönetici model" olmadan da doğru modelin seçildiğini kanıtlamak.
 */
import { routeIntent, resolveModel } from '../lib/router';

let failed = 0;
let passed = 0;

function expectModel(input: string, expected: string, opts: { previousModel?: string; forced?: string } = {}) {
  const d = opts.forced ? resolveModel(opts.forced, input, opts.previousModel) : routeIntent(input, { previousModel: opts.previousModel });
  const ok = d.model === expected;
  if (ok) {
    passed++;
    console.log(`✓ "${input}" → ${d.model} (${d.label})`);
  } else {
    failed++;
    console.error(`✗ "${input}" → ${d.model}, beklenen ${expected} (${d.reason})`);
  }
}

function expectTrue(name: string, cond: boolean, detail = '') {
  if (cond) {
    passed++;
    console.log(`✓ ${name}`);
  } else {
    failed++;
    console.error(`✗ ${name} ${detail}`);
  }
}

// Güncel veri → tek çağrıda web
expectModel('Hey Yankı bugün borsa gündemi nasıl?', 'web');
expectModel('dolar kuru kaç TL oldu', 'web');
expectModel('hava durumu Malatya', 'web');
expectModel('son dakika haber var mı', 'web');
expectModel('bitcoin fiyatı ne', 'web');

// Derin analiz
expectModel('yapay zekâ trendlerini araştır', 'deep');
expectModel('bu iki telefonu karşılaştır', 'deep');
expectModel('bana bir strateji planı hazırla', 'deep');

// Kod (güncel veri kelimesi geçse bile kod öncelikli)
expectModel('bugün react native fetch hatası alıyorum', 'code');
expectModel('typescript için bir fonksiyon yaz', 'code');

// Kısa sohbet
expectModel('merhaba', 'fast');
expectModel('teşekkürler', 'fast');

// Devam sorusu: önceki model korunur
expectModel('peki ya yarın', 'web', { previousModel: 'web' });
expectModel('bunu biraz aç', 'deep', { previousModel: 'deep' });

// Elle seçim her zaman kazanır
expectModel('bugün borsa nasıl', 'fast', { forced: 'fast' });

expectTrue('kişisel plan web aramasına yönelmez', resolveModel('auto', 'bugün ne yapmalıyım').kind === 'personal');
expectTrue('kişisel borsa takibi web aramasına yönelmez', resolveModel('auto', 'borsa takiplerimi göster').kind === 'personal');

// Otomatik mod
expectTrue('otomatik: web sinyali', resolveModel('auto', 'bugün dolar kaç').model === 'web');
expectTrue('otomatik: kısa selam', resolveModel('auto', 'selam').model === 'fast');

// Önce-kısa ilkesi: quick/general yanıtlarında detay düğmesi açık, token sınırı düşük
const quick = routeIntent('nasılsın');
expectTrue('kısa yanıt detay sunar', quick.offerDetail === true);
expectTrue('kısa yanıt token sınırı ≤ 400', quick.maxTokens <= 400, `(${quick.maxTokens})`);
const web = routeIntent('bugün hava nasıl');
expectTrue('web detay sunmaz (zaten uzun)', web.offerDetail === false);
expectTrue('web en fazla 1000 token', web.maxTokens <= 1000, `(${web.maxTokens})`);
const deep = routeIntent('detaylı araştır');
expectTrue('deep 2200 token üst sınırı', deep.maxTokens === 2200, `(${deep.maxTokens})`);

// Gecikme etiketi var
expectTrue('tahmini gecikme etiketi', /\d/.test(routeIntent('selam').eta));

console.log(`\n${passed} geçti, ${failed} başarısız`);
if (failed > 0) process.exit(1);
