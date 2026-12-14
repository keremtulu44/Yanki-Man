import { advanceReminderSetup, parseReminderTime, reminderInputProblem, reminderSetupPrompt, splitReminderRequest, startReminderSetup } from '../lib/reminder-time';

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
const noun = splitReminderRequest('10 dk sonra su içmeyi hatırlatma kur ve notlarıma bak');
check(noun?.reminder === '10 dk sonra su içmeyi hatırlatma kur' && noun.followUp === 'notlarıma bak', 'isim biçimli hatırlatma ve takip isteği güvenle ayrılır');
const prefix = splitReminderRequest('hatırlatıcı kur: 10 dk sonra su içmeyi ve bugün hava nasıl?');
check(prefix?.reminder === 'hatırlatıcı kur: 10 dk sonra su içmeyi' && prefix.followUp === 'bugün hava nasıl', 'başta hatırlatıcı kur formu ve ayrı soru ayrılır');
check(splitReminderRequest('hatırlatıcı kur: su ve ilaç') === null, 'isim formundaki ve yalnız konu bağlacıysa bölünmez');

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
const asciiTomorrow = parseReminderTime('yarin 14:30 doktor randevusu hatırlat', fixedNow);
check(!!asciiTomorrow && new Date(asciiTomorrow.dueAt).getDate() === 14 && new Date(asciiTomorrow.dueAt).getHours() === 14, 'ASCII yarin also moves to tomorrow');
check(parseReminderTime('hatırlatıcı kur: 10 dk sonra su içmeyi', fixedNow)?.text === 'su içmeyi', 'hatırlatıcı kur wrapper never becomes subject');
check(reminderInputProblem('ilaç hatırlat') === 'time', 'missing time is classified separately');
check(reminderInputProblem('10 dk sonra hatırlat') === 'text', 'time without subject asks for text');
check(reminderInputProblem('hatırlatıcı kur') === 'text', 'bare create asks for subject before time');
check(reminderInputProblem('yarın 25:00 ilaç hatırlat') === 'invalid_time', 'invalid explicit time is classified separately');
const pendingTime = startReminderSetup('ilaç hatırlat', 'turn-1', fixedNow);
check(pendingTime.text === 'ilaç' && pendingTime.awaiting === 'time', 'missing time preserves subject');
const completed = advanceReminderSetup(pendingTime, 'yarın 09:00', fixedNow);
check(completed.requestId === 'turn-1' && completed.text === 'ilaç' && !!completed.dueAt && new Date(completed.dueAt).getDate() === 14, 'clarification preserves request ID and subject');
const pendingSubject = startReminderSetup('10 dk sonra hatırlat', 'turn-2', fixedNow);
check(pendingSubject.dueAt === fixedNow.getTime() + 600_000 && pendingSubject.awaiting === 'text', 'missing subject preserves parsed due time');
const withSubject = advanceReminderSetup(pendingSubject, 'bir ilaç al', fixedNow);
check(withSubject.text === 'bir ilaç al' && withSubject.dueAt === pendingSubject.dueAt, 'subject clarification preserves time and meaningful words');
const invalid = startReminderSetup('yarın 25:00 ilaç hatırlat', 'turn-3', fixedNow);
check(invalid.text === 'ilaç' && invalid.invalidTime === true && /Geçerli/.test(reminderSetupPrompt(invalid)), 'invalid time prompts for a valid future time');
console.log(`\nReminder checks: ${failures} failed`);
if (failures) process.exit(1);
