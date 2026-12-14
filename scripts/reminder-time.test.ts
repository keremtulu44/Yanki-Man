import { parseReminderTime, splitReminderRequest } from '../lib/reminder-time';

let failures = 0;
function check(ok: boolean, label: string) {
  console.log(`${ok ? '✓' : '✗'} ${label}`);
  if (!ok) failures++;
}

const wrappers = parseReminderTime('10 dk sonra bana su içmeyi hatırlat');
check(wrappers?.text === 'su içmeyi', 'bana gibi komut sarmalayıcıları reminder metninden çıkarılır');
const pronoun = parseReminderTime('10 dk sonra şunu hatırlat: toplantıya gir');
check(pronoun?.text === 'toplantıya gir', 'şunu + iki nokta üst üste gövdeye sızmaz');
const split = splitReminderRequest('10 dk sonra su içmeyi hatırlat, bir de notlarıma bak');
check(split?.reminder === '10 dk sonra su içmeyi hatırlat' && split.followUp === 'notlarıma bak', 'hatırlatıcı ve ayrı takip isteği bölünür');
check(splitReminderRequest('10 dk sonra su içmeyi hatırlat') === null, 'tek hatırlatıcı isteği gereksiz bölünmez');

const before = Date.now();
const medicine = parseReminderTime('10 dakika sonra ilacımı alacağım hatırlat');
const after = Date.now();
check(medicine?.text === 'ilacımı alacağım', 'Türkçe 10 dakika ilaç hatırlatıcısının metni doğru ayıklanır');
check(!!medicine && medicine.dueAt >= before + 10 * 60_000 && medicine.dueAt <= after + 10 * 60_000, 'dakika cinsinden göreli zaman doğru hesaplanır');

const tea = parseReminderTime('30 dk sonra çay');
check(tea?.text === 'çay' && !!tea && tea.dueAt >= Date.now() + 29 * 60_000, 'kısa dk yazımı desteklenir');
const vitamins = parseReminderTime('20 dakika sonra vitamin hatırlatma');
check(vitamins?.text === 'vitamin', 'hatırlatma kelimesinin kalıntısı konu metnine sızmaz');

const expectedTomorrow = new Date();
expectedTomorrow.setDate(expectedTomorrow.getDate() + 1);
expectedTomorrow.setHours(14, 30, 0, 0);
const tomorrow = parseReminderTime('yarın 14:30 doktor randevusu hatırlat');
check(tomorrow?.text === 'doktor randevusu', 'yarın saatli metinden hatırlatma konusu ayrılır');
check(!!tomorrow && Math.abs(tomorrow.dueAt - expectedTomorrow.getTime()) < 60_000, 'yarın tarihi gelecek güne kurulur');

check(parseReminderTime('10 dakika sonra hatırlat') === null, 'konusu olmayan zaman isteği yanlış hatırlatıcı oluşturmaz');
check(parseReminderTime('ilacımı alacağım hatırlat') === null, 'zaman belirtilmeyen komut otomatik saat uydurmaz');

const fixedNow = new Date(2026, 11, 13, 10, 0, 0);
const tomorrowEvening = parseReminderTime('yarın akşam 8:00 ilaç hatırlat', fixedNow);
check(!!tomorrowEvening && new Date(tomorrowEvening.dueAt).getDate() === 14 && new Date(tomorrowEvening.dueAt).getHours() === 20, 'yarın akşam 8 akşam saatine ve doğru güne kurulur');
check(tomorrowEvening?.text === 'ilaç', 'gün ve gün bölümü hatırlatma metninden çıkarılır');
const simpleEvening = parseReminderTime('yarın akşam 8 ilaç hatırlat', fixedNow);
check(!!simpleEvening && new Date(simpleEvening.dueAt).getHours() === 20, 'dakikasız akşam saati doğru yorumlanır');
check(parseReminderTime('bugün 09:00 ilaç hatırlat', fixedNow) === null, 'bugünün geçmiş saati yarına ötelenmez');
check(parseReminderTime('yarın 25:00 ilaç hatırlat', fixedNow) === null, 'geçersiz saat parça olarak ayrıştırılmaz');
check(parseReminderTime('0 saat sonra ilaç hatırlat', fixedNow) === null, 'sıfır saat sonraya hatırlatıcı kurulmaz');
console.log(`\nReminder checks: ${failures} failed`);
if (failures) process.exit(1);
