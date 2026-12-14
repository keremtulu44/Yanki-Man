/**
 * Yönlendirici davranış testleri — `npm run test:router`
 * Amaç: "yönetici model" olmadan da doğru modelin seçildiğini kanıtlamak.
 */
import { routeIntent, resolveModel } from '../lib/router';
import { extractSources } from '../lib/research-map';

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

// Concrete current facts open web; generic mentions and concepts do not.
expectModel('Hey Yankı bugün borsa gündemi nasıl?', 'web');
expectModel('dolar kuru kaç TL oldu', 'web');
expectModel('hava durumu Malatya', 'web');
expectModel('son dakika haber var mı', 'web');
expectModel('bitcoin fiyatı ne', 'web');
expectModel('dolar nedir', 'fast');
expectModel('hava nasıl oluşur', 'fast');

// Araştırma yalnız açık kullanıcı isteğinde web'e gider
expectModel('yapay zekâ trendlerini araştır', 'web');
expectModel('araştır bugün hava durumu Malatya', 'web');

// Derin analiz (araştırma istemeden)
expectModel('yapay zekâ trendlerini detaylı açıkla', 'deep');
expectModel('bu iki telefonu karşılaştır', 'deep');
expectModel('bana bir strateji planı hazırla', 'deep');

// Kod (güncel veri kelimesi geçse bile kod öncelikli)
expectModel('bugün react native fetch hatası alıyorum', 'code');
expectModel('typescript için bir fonksiyon yaz', 'code');

// Kısa sohbet
expectModel('merhaba', 'fast');
expectModel('teşekkürler', 'fast');

// Devam sorusu: önceki model korunur
expectModel('peki ya yarın', 'fleet', { previousModel: 'web' });
expectTrue('web devamında yeni arama açılmaz', !routeIntent('peki ya yarın', { previousModel: 'web' }).needsFreshData);
expectModel('bunu biraz aç', 'deep', { previousModel: 'deep' });

// Manual selection applies to ordinary requests; live facts and explicit research stay web.
expectModel('kısa bir şiir yaz', 'fast', { forced: 'fast' });
expectModel('bugün borsa nasıl', 'web', { forced: 'fast' });
expectModel('Kayseri hava durumunu araştırır mısın', 'web', { forced: 'fast' });

expectTrue('kişisel plan web aramasına yönelmez', resolveModel('auto', 'bugün ne yapmalıyım').kind === 'personal');
expectTrue('ekli Türkçe not eki kişisel yönlendirmeyi korur', resolveModel('auto', 'notlarıma bakar mısın').kind === 'personal');
expectTrue('kişisel borsa takibi web aramasına yönelmez', resolveModel('auto', 'borsa takiplerimi göster').kind === 'personal');

// Otomatik mod
expectTrue('otomatik: somut taze veri web aramasını açar', resolveModel('auto', 'bugün dolar kaç').model === 'web');
expectTrue('otomatik: açık araştırma web aramasını açar', resolveModel('auto', 'doları araştır').model === 'web');
expectTrue('otomatik: kısa selam', resolveModel('auto', 'selam').model === 'fast');

// Önce-kısa ilkesi: quick/general yanıtlarında detay düğmesi açık, token sınırı düşük
const quick = routeIntent('nasılsın');
expectTrue('kısa yanıt detay sunar', quick.offerDetail === true);
expectTrue('kısa yanıt token sınırı ≤ 400', quick.maxTokens <= 400, `(${quick.maxTokens})`);
const web = routeIntent('araştır bugün hava nasıl');
expectTrue('araştırma cevabı kaynaklı detay sunar', web.offerDetail === true);
expectTrue('web en fazla 1000 token', web.maxTokens <= 1000, `(${web.maxTokens})`);
expectTrue('araştır web taze veri ister', web.needsFreshData === true);
expectTrue('araştır istemeyen somut hava sorusu da taze veri ister', routeIntent('bugün hava nasıl').needsFreshData === true);
expectTrue('kaynak URL listesi noktalama işaretlerini temizler ve tekilleştirir', JSON.stringify(extractSources('Kaynak https://example.org/a). ve https://example.org/a.')) === JSON.stringify(['https://example.org/a']));
expectTrue('bozuk URL metni kaynak olarak gösterilmez', extractSources('https://[bozuk').length === 0);
const deep = routeIntent('detaylı karşılaştır');
expectTrue('deep 2200 token üst sınırı', deep.maxTokens === 2200, `(${deep.maxTokens})`);

// Gecikme etiketi var
expectTrue('tahmini gecikme etiketi', /\d/.test(routeIntent('selam').eta));

console.log(`\n${passed} geçti, ${failed} başarısız`);
if (failed > 0) process.exit(1);
