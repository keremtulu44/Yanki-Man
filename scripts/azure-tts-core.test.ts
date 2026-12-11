import {
  azureTtsEndpoint,
  azureTtsError,
  buildAzureSsml,
  DEFAULT_AZURE_TTS_VOICE,
} from '../lib/azure-tts-core';

let failed = 0;
function check(condition: boolean, label: string) {
  if (!condition) {
    failed++;
    console.error(`✗ ${label}`);
  } else console.log(`✓ ${label}`);
}

check(
  azureTtsEndpoint(' WestEurope ') === 'https://westeurope.tts.speech.microsoft.com/cognitiveservices/v1',
  'region normalize edilip Azure endpoint oluşturulur',
);
check(
  (() => { try { azureTtsEndpoint('https://evil.invalid'); return false; } catch { return true; } })(),
  'endpoint alanı region dışı metne kapalı',
);
const ssml = buildAzureSsml('Merhaba & <dünya>', DEFAULT_AZURE_TTS_VOICE, { rate: 1.1, pitch: 0.9 });
check(ssml.includes('tr-TR-AhmetNeural'), 'varsayılan Türkçe Neural ses SSML’de');
check(ssml.includes('Merhaba &amp; &lt;dünya&gt;'), 'SSML metni XML escape edilir');
check(ssml.includes('rate="110%"') && ssml.includes('pitch="-10%"'), 'hız/perde SSML’ye aktarılır');
check(azureTtsError(401).includes('anahtarı'), '401 hatası Türkçe ve düzeltilebilir');
check(azureTtsError(429).includes('yerel sesle'), 'kota hatasında yerel yedek açıklanır');

if (failed) process.exit(1);
console.log(`\nAzure TTS çekirdek testleri: ${7 - failed} geçti, ${failed} başarısız`);
