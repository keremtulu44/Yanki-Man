import assert from 'node:assert/strict';
import { routeIntent, resolveModel, formatRouteLabel } from '../lib/router';
import { isExplicitWebRequest, isLiveDataRequest, isWeatherRequest, weatherLocationMentioned, webSearchQuery, webResponseIssue } from '../lib/web-intent';
import { speechForReply, toSpeech } from '../lib/text';
import { extractSources } from '../lib/research-map';

function mock(path: string, exports: object) {
  const id = require.resolve(path);
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule;
}

interface Scenario {
  input: string;
  model: string;
  route: string;
  response?: string;
  screen: string;
  spoken: string;
  query?: string;
  selected?: string;
  filters?: string;
}

const source = (path: string) => `https://example.org/${path}`;
const weather = (value: string, path = 'mgm') => `${value} [1](${source(path)})\n\n## Kaynaklar\n- [MGM](${source(path)})`;
const scenarios: Scenario[] = [
  { input: 'saat kaç?', model: 'local', route: 'local', screen: 'Saat 14:30 (Türkiye saati).', spoken: 'Saat 14:30 (Türkiye saati).', filters: 'API yok' },
  { input: 'bugünün tarihi ne?', model: 'local', route: 'local', screen: 'Bugün 14 Aralık 2026 Pazartesi.', spoken: 'Bugün 14 Aralık 2026 Pazartesi.', filters: 'API yok' },
  { input: 'hava durumu Kayseri', model: 'web', route: 'web', response: weather('Kayseri’de 4 °C, parçalı bulutlu.'), screen: weather('Kayseri’de 4 °C, parçalı bulutlu.'), spoken: 'Kayseri’de 4 santigrat derece, parçalı bulutlu.', query: 'hava durumu Kayseri', filters: 'URL, atıf, kaynak başlığı/listesi' },
  { input: 'Araştır: Kayseri’de yarın hava nasıl?', model: 'web', route: 'web', response: weather('Kayseri’de yarın yağmur bekleniyor.', 'forecast'), screen: weather('Kayseri’de yarın yağmur bekleniyor.', 'forecast'), spoken: 'Kayseri’de yarın yağmur bekleniyor.', query: 'Kayseri’de yarın hava nasıl', filters: 'komut sözcüğü, URL, kaynak listesi' },
  { input: 'Kayseri hava durumunu araştırır mısın?', model: 'web', route: 'web', response: weather('Kayseri’de 4 °C.'), screen: weather('Kayseri’de 4 °C.'), spoken: 'Kayseri’de 4 santigrat derece.', query: 'Kayseri hava durumunu', filters: 'Türkçe ek, soru eki, URL' },
  { input: 'Kayseri hava durumu için araştırma yap', model: 'web', route: 'web', selected: 'fast', response: weather('Kayseri’de hava açık.'), screen: weather('Kayseri’de hava açık.'), spoken: 'Kayseri’de hava açık.', query: 'Kayseri hava durumu', filters: 'açık komut manuel fast’ı ezer' },
  { input: 'dolar kaç TL?', model: 'web', route: 'web', response: 'Dolar 42,35 TL. [1](https://example.org/tcmb)\n\nKaynaklar:\n- https://example.org/tcmb', screen: 'Dolar 42,35 TL. [1](https://example.org/tcmb)\n\nKaynaklar:\n- https://example.org/tcmb', spoken: 'Dolar 42,35 lira.', query: 'dolar kaç TL', filters: 'URL, atıf, kaynak listesi, TL→lira' },
  { input: 'euro kuru bugün ne kadar?', model: 'web', route: 'web', response: 'Euro 45,10 TL.\n\nKaynak: https://example.org/ecb', screen: 'Euro 45,10 TL.\n\nKaynak: https://example.org/ecb', spoken: 'Euro 45,10 lira.', query: 'euro kuru bugün ne kadar', filters: 'tek satır kaynak, URL' },
  { input: 'iPhone 15 fiyatı ne kadar?', model: 'web', route: 'web', response: 'iPhone 15 fiyatı 29.999 ₺.\n\nSources\n- https://example.org/store', screen: 'iPhone 15 fiyatı 29.999 ₺.\n\nSources\n- https://example.org/store', spoken: 'iPhone 15 fiyatı 29.999 lira.', query: 'iPhone 15 fiyatı ne kadar', filters: 'İngilizce kaynak başlığı, ₺→lira' },
  { input: 'bugün Türkiye’de son dakika haberleri', model: 'web', route: 'web', response: 'Güncel haber özeti hazır.\n\n## References\n- https://example.org/news', screen: 'Güncel haber özeti hazır.\n\n## References\n- https://example.org/news', spoken: 'Güncel haber özeti hazır.', query: 'bugün Türkiye’de son dakika haberleri', filters: 'References, URL' },
  { input: 'Yapay zekâ trendlerini araştır', model: 'web', route: 'web', response: 'Üç trend öne çıkıyor.\n\n## Kaynaklar\n- https://example.org/ai', screen: 'Üç trend öne çıkıyor.\n\n## Kaynaklar\n- https://example.org/ai', spoken: 'Üç trend öne çıkıyor.', query: 'Yapay zekâ trendlerini', filters: 'sondaki araştır, kaynak listesi' },
  { input: 'internette Kuantum bilgisayar nedir ara', model: 'web', route: 'web', response: 'Kuantum bilgisayar, kübit kullanır.\n\nKaynak: https://example.org/quantum', screen: 'Kuantum bilgisayar, kübit kullanır.\n\nKaynak: https://example.org/quantum', spoken: 'Kuantum bilgisayar, kübit kullanır.', query: 'Kuantum bilgisayar nedir', filters: 'açık web komutu, kaynak satırı' },
  { input: 'Dolar nedir?', model: 'fast', route: 'quick', response: 'Dolar, ABD para birimidir.', screen: 'Dolar, ABD para birimidir.', spoken: 'Dolar, ABD para birimidir.', filters: 'kavram → web yok' },
  { input: 'Hava nasıl oluşur?', model: 'fast', route: 'quick', response: 'Hava, gazlardan oluşan bir karışımdır.', screen: 'Hava, gazlardan oluşan bir karışımdır.', spoken: 'Hava, gazlardan oluşan bir karışımdır.', filters: 'kavram → web yok' },
  { input: '12 çarpı 8 kaç eder?', model: 'fast', route: 'quick', response: '96.', screen: '96.', spoken: '96.', filters: 'matematik → hızlı model' },
  { input: '2 + 2 kaç eder?', model: 'fast', route: 'quick', response: '2 + 2 = 4.', screen: '2 + 2 = 4.', spoken: '2 artı 2 eşittir 4.', filters: 'matematik sembolleri' },
  { input: 'Fotosentez nedir?', model: 'fast', route: 'quick', response: 'Fotosentez, bitkilerin ışıkla besin üretmesidir.', screen: 'Fotosentez, bitkilerin ışıkla besin üretmesidir.', spoken: 'Fotosentez, bitkilerin ışıkla besin üretmesidir.', filters: 'genel bilgi → web yok' },
  { input: 'Yapay zekâ trendlerini detaylı analiz et', model: 'deep', route: 'deep', response: 'Özet: üç ana trend var.', screen: 'Özet: üç ana trend var.', spoken: 'Özet: üç ana trend var.', filters: 'açık analiz → deep' },
  { input: 'React Native fetch hatası alıyorum', model: 'code', route: 'code', response: 'Hata mesajını paylaş.\n```js\nfetch(url)\n```', screen: 'Hata mesajını paylaş.\n```js\nfetch(url)\n```', spoken: 'Hata mesajını paylaş.', filters: 'kod bloğu okunmaz' },
  { input: 'Bugün ne yapmalıyım?', model: 'fleet', route: 'personal', response: 'Önce bekleyen işlerini kontrol et.', screen: 'Önce bekleyen işlerini kontrol et.', spoken: 'Önce bekleyen işlerini kontrol et.', filters: 'kişisel plan → web yok' },
];

let ready = true;
let response = '';
let history: { id?: string; role: string; content: string }[] = [];
let calls: { messages: any[]; options: any }[] = [];
let contextCalls = 0;
mock('../lib/apiwrapper', {
  isApiReady: () => ready,
  chatWithYanki: async (messages: any[], options: any) => {
    calls.push({ messages, options });
    options.onModel?.(options.model);
    if (response === '__throw__') throw new Error('sunucu kapalı');
    return response;
  },
});
mock('../lib/memory', { buildSmartContext: async () => { contextCalls++; return []; } });
mock('../lib/storage', { getChatHistory: async () => history });

const { askYankiSmart } = require('../lib/assistant') as typeof import('../lib/assistant');
const now = Date.parse('2026-12-14T11:30:00Z');

async function main() {
  assert.equal(scenarios.length, 20);
  console.log('| # | İstek | Rota/model | Ekran (mock) | TTS | Filtre |');
  console.log('|---|---|---|---|---|---|');
  for (const [index, item] of scenarios.entries()) {
    calls = []; contextCalls = 0; history = []; response = item.response ?? '';
    let routeSeen = '';
    const result = await askYankiSmart({ text: item.input, selectedModel: item.selected ?? 'auto', now, onRoute: (route) => { routeSeen = route.model; } });
    assert.equal(result.route.kind, item.route, item.input);
    assert.equal(result.route.model, item.model, item.input);
    assert.equal(result.actualModel, item.model, item.input);
    assert.equal(routeSeen, item.model, item.input);
    assert.equal(result.text, item.screen, item.input);
    assert.equal(speechForReply(result.text, !!result.researchContext), item.spoken, item.input);
    if (item.model === 'local') {
      assert.equal(calls.length, 0, item.input);
    } else {
      assert.equal(calls.length, 1, item.input);
      assert.equal(calls[0].options.model, item.model, item.input);
      assert.equal(calls[0].options.stream, item.model !== 'web', item.input);
      if (item.model === 'web') {
        assert.equal(calls[0].options.tag, 'chat-web');
        assert.equal(calls[0].messages.at(-1).content, item.query, item.input);
        assert.equal(contextCalls, 0, 'fresh web must not send unrelated personal/chat context');
        assert.ok(result.researchContext?.sources?.length, item.input);
        assert.equal(result.researchContext?.timestamp, now);
      }
    }
    const screen = item.screen.replace(/\n/g, ' / ');
    console.log(`| ${index + 1} | ${item.input} | ${item.route}/${item.model} | ${screen} | ${item.spoken} | ${item.filters ?? ''} |`);
  }

  calls = []; ready = false;
  const localOffline = await askYankiSmart({ text: 'saat kaç', selectedModel: 'auto', now });
  assert.equal(localOffline.actualModel, 'local'); assert.equal(calls.length, 0);
  const missingCity = await askYankiSmart({ text: 'hava durumu', selectedModel: 'auto', now });
  assert.equal(missingCity.text, 'Hangi şehir için hava durumunu araştırayım?'); assert.equal(calls.length, 0); assert.equal(missingCity.route.offerDetail, false);
  const missingTopic = await askYankiSmart({ text: 'araştır', selectedModel: 'auto', now });
  assert.equal(missingTopic.text, 'Neyi araştırmamı istersin?'); assert.equal(calls.length, 0); assert.equal(missingTopic.route.offerDetail, false);
  const slashTopic = await askYankiSmart({ text: '/ara', selectedModel: 'auto', now });
  assert.equal(slashTopic.text, 'Neyi araştırmamı istersin?'); assert.equal(calls.length, 0);
  await assert.rejects(askYankiSmart({ text: 'Kayseri hava durumu', selectedModel: 'auto', now }), /API bağlantısı gerekli/);

  ready = true; calls = []; response = weather('Kayseri’de 4 °C.');
  const cityReply = await askYankiSmart({ text: 'Kayseri', selectedModel: 'auto', previousAssistantText: 'Hangi şehir için hava durumunu araştırayım?', now });
  assert.equal(cityReply.route.model, 'web'); assert.equal(calls[0].messages.at(-1).content, 'Hava durumu Kayseri');
  calls = []; response = weather('Kayseri’de 4 °C.');
  await askYankiSmart({ text: 'hava durumu', selectedModel: 'auto', weatherLocation: 'Kayseri', now });
  assert.equal(calls[0].messages.at(-1).content, 'hava durumu Kayseri');

  calls = []; history = [{ id: 'u1', role: 'user', content: 'Fotosentez nedir?' }]; response = 'Fotosentez araştırması.\n\nKaynak: https://example.org/photo';
  const pronoun = await askYankiSmart({ text: 'bunu araştır', selectedModel: 'auto', now });
  assert.equal(pronoun.route.model, 'web'); assert.equal(calls[0].messages.at(-1).content, 'Fotosentez nedir');

  calls = []; history = []; response = 'Tam tahmin yapamam.';
  await assert.rejects(askYankiSmart({ text: 'Kayseri hava durumu', selectedModel: 'auto', now }), /canlı kaynak doğrulayamadı/);
  assert.equal(calls[0].options.model, 'web');
  response = 'Kayseri 4 °C.';
  await assert.rejects(askYankiSmart({ text: 'Kayseri hava durumu', selectedModel: 'auto', now }), /kaynak bağlantısı döndürmedi/);
  response = '__throw__';
  await assert.rejects(askYankiSmart({ text: 'Kayseri hava durumu', selectedModel: 'auto', now }), /Web araştırması tamamlanamadı/);

  response = 'Genel araştırma özeti.';
  const noSource = await askYankiSmart({ text: 'Yapay zekâ trendlerini araştır', selectedModel: 'auto', now });
  assert.match(noSource.text, /bağımsız doğrulanmadı/);

  const snapshot = { kind: 'research' as const, query: 'Kayseri hava durumu', result: 'Önceki sonuç', sources: ['https://example.org/old'], timestamp: now };
  calls = []; response = 'Önceki sonucu genişlettim.';
  const detail = await askYankiSmart({ text: 'bunu biraz daha detaylandırır mısın', selectedModel: 'web', previousModel: 'web', researchContext: snapshot, now });
  assert.equal(detail.route.model, 'fleet'); assert.equal(calls[0].options.model, 'fleet'); assert.equal(calls[0].options.stream, true);
  assert.equal(detail.researchContext, snapshot); assert.match(JSON.stringify(calls[0].messages), /Önceki sonuç/);

  assert.equal(isExplicitWebRequest('araştırma yapma'), false);
  assert.equal(isExplicitWebRequest('araştırma nedir'), false);
  assert.equal(isExplicitWebRequest('araştırmalarım'), false);
  assert.equal(isExplicitWebRequest('notlarımda araştır'), false);
  assert.equal(resolveModel('web', 'notlarımda araştır').kind, 'personal');
  assert.equal(routeIntent('notlarımı göster', { forcedModel: 'web' }).kind, 'personal');
  assert.equal(isExplicitWebRequest('web’de güneş enerjisi ara'), true);
  assert.equal(isExplicitWebRequest('araştırıver'), true);
  assert.equal(isExplicitWebRequest('araştırabilir misin'), true);
  assert.equal(isLiveDataRequest('bugün ne yapmalıyım'), false);
  assert.equal(isLiveDataRequest('hatırlatıcı kur'), false);
  assert.equal(isLiveDataRequest('dolar kuru'), true);
  assert.equal(isLiveDataRequest('doların kuru'), true);
  assert.equal(isLiveDataRequest('2 artı 2 ne kadar eder?'), false);
  assert.equal(resolveModel('auto', '2 artı 2 ne kadar eder?').model, 'fast');
  assert.equal(isWeatherRequest('hava nasıl oluşur'), false);
  assert.equal(weatherLocationMentioned('hava durumu'), false);
  assert.equal(weatherLocationMentioned('Kayseri'), true);
  assert.equal(webSearchQuery('Araştır: Kayseri hava durumu'), 'Kayseri hava durumu');
  assert.equal(webSearchQuery('Kayseri hava durumunu araştırır mısın'), 'Kayseri hava durumunu');
  assert.equal(webResponseIssue('Tam tahmin yapamam.'), 'refusal');
  assert.equal(webResponseIssue('Şu anki hava durumunu sağlayamam.'), 'refusal');
  assert.equal(webResponseIssue('Güncel veriye erişimim yok.'), 'refusal');
  assert.equal(webResponseIssue('Kayseri 4 °C.', true), 'no-source');
  assert.equal(resolveModel('fast', 'dolar kaç TL').model, 'web');
  assert.equal(routeIntent('bugün ne yapmalıyım').kind, 'personal');
  assert.equal(formatRouteLabel({ label: 'Canlı web araması', model: 'web' }, ['Sohbet geçmişi'], 'web'), 'Canlı web araması · Yerel: Sohbet geçmişi');
  assert.equal(formatRouteLabel({ label: 'Hava · şehir gerekli', model: 'web' }, [], 'local'), 'Hava · şehir gerekli · Model çağrılmadı');
  assert.equal(formatRouteLabel({ label: 'Derin analiz', model: 'deep' }, [], 'fleet'), 'Derin analiz · Rota: deep · İstek modeli: fleet');

  assert.equal(toSpeech('Kaynak: https://example.org/a'), '');
  assert.equal(toSpeech('## Kaynaklar\n- [MGM](https://example.org/a)'), '');
  assert.equal(toSpeech('Özet.\n\nSources (2):\n- https://example.org/a'), 'Özet.');
  assert.equal(toSpeech('Özet. Kaynak: https://example.org/a'), 'Özet.');
  assert.equal(toSpeech('Özet. Sources: [MGM](https://example.org/a)'), 'Özet.');
  assert.equal(toSpeech('Özet.\n\n## Kaynaklar\n- https://example.org/a\n\n## Not\nDikkat.'), 'Özet. Not Dikkat.');
  assert.equal(toSpeech('Fiyat 42 TL. [1](https://example.org/a) 【2】'), 'Fiyat 42 lira.');
  assert.equal(toSpeech('Özet (https://example.org/a).'), 'Özet.');
  assert.equal(toSpeech('Özet [kaynak] [source].'), 'Özet.');
  assert.equal(toSpeech('Sıcaklık 4 °C, değişim %2.'), 'Sıcaklık 4 santigrat derece, değişim yüzde 2.');
  assert.equal(toSpeech('Tablo:\n| A | B |\n|---|---|\n| 1 | 2 |'), 'Tablo:');
  assert.equal(toSpeech('{"action":"record.list"}'), '');
  assert.equal(toSpeech('```js\nfetch(url)\n```'), '');
  assert.equal(speechForReply('Özet.\n\nKaynak: https://example.org/a', true), 'Özet.');
  assert.deepEqual(extractSources('https://example.org/a). https://example.org/a'), ['https://example.org/a']);
  console.log('\n✓ 20 senaryo + şehir/konu netleştirme, hata, devam, model ve TTS filtre kontrolleri');
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
