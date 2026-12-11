import { parseReminderReply } from '../lib/reminder-reply';

const cases: Array<[string, unknown]> = [
  ['Aldım', { type: 'done' }],
  ['Evet, ilacımı aldım.', { type: 'done' }],
  ['Tamamlandı', { type: 'unknown' }],
  ['10 dakika sonra bir daha hatırlatır mısın?', { type: 'snooze', minutes: 10 }],
  ['5 dk sonra tekrar hatırlat', { type: 'snooze', minutes: 5 }],
  ['Ertele', { type: 'snooze', minutes: 10 }],
  ['Evet ama sonra hatırlat', { type: 'snooze', minutes: 10 }],
  ['0 dakika sonra', { type: 'snooze', minutes: 1 }],
  ['9999 dakika sonra', { type: 'snooze', minutes: 1440 }],
  ['', { type: 'unknown' }],
  ['Hayır', { type: 'unknown' }],
];

let failures = 0;
for (const [input, expected] of cases) {
  const actual = parseReminderReply(input);
  const ok = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${ok ? '✓' : '✗'} ${JSON.stringify(input)} → ${JSON.stringify(actual)}`);
  if (!ok) failures++;
}
console.log(`\n${cases.length - failures} passed, ${failures} failed`);
if (failures) process.exit(1);
