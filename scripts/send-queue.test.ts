/**
 * Production boundary test for queued voice sends (not a React-render test).
 *
 * The exact dispatcher called by app/index.tsx must preserve `origin: voice`
 * while forcing `fromVoice: false`, because the live voice session was cancelled
 * when the request was queued.
 */
import {
  createQueuedSend,
  dispatchQueuedSend,
  queuedSendTexts,
  SendOrigin,
} from '../lib/send-queue';

let passed = 0;
let failed = 0;
function check(condition: unknown, label: string) {
  if (condition) {
    passed++;
    console.log(`  ✓ ${label}`);
  } else {
    failed++;
    console.log(`  ✗ ${label}`);
  }
}

async function main() {
  const voice = createQueuedSend('  bunu sonra gönder  ', 'voice');
  const typed = createQueuedSend('bir metin isteği', 'typed');
  check(voice.text === 'bunu sonra gönder', 'kuyruk metni kırpılır');
  check(voice.origin === 'voice', 'ses kaynağı kuyrukta saklanır');
  check(JSON.stringify(queuedSendTexts([voice, typed])) === JSON.stringify(['bunu sonra gönder', 'bir metin isteği']), 'UI için kuyruk metinleri sırası korunur');

  const calls: Array<{ text: string; fromVoice: boolean; origin: SendOrigin }> = [];
  await dispatchQueuedSend(voice, async (text, fromVoice, origin) => {
    calls.push({ text, fromVoice, origin });
  });

  check(calls.length === 1, 'üretim dispatcher gönderimi bir kez yapar');
  check(calls[0]?.text === 'bunu sonra gönder', 'doğru metin send sınırına ulaşır');
  check(calls[0]?.origin === 'voice', 'ses kaynağı send sınırına kadar korunur');
  check(calls[0]?.fromVoice === false, 'kuyruktan gönderim canlı ses turu / mikrofon açmaz');

  const snapshot = { kind: 'research' as const, query: 'Pil', result: 'Seçili bulgu' };
  const research = createQueuedSend('araştırmayı açıkla', 'typed', snapshot);
  let queuedResult = '';
  await dispatchQueuedSend(research, async (_text, _voice, _origin, context) => { queuedResult = context?.result ?? ''; });
  check(queuedResult === 'Seçili bulgu', 'kuyruk seçili araştırma içeriğini korur');

  console.log(`\n${passed} geçti, ${failed} başarısız`);
  if (failed) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
