/** Pure Turkish intent and web-response rules shared by chat, tools and tests. */
import { extractSources } from './research-map';
import { hasPersonalDomain } from './context-filter';

export function foldWebText(input: string): string {
  return input.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
}

const boundary = (pattern: string) => new RegExp(`(?:^|[^a-z0-9])(?:${pattern})(?=$|[^a-z0-9])`, 'u');
const verb = boundary('arastir|arastirir|arastirabilir|arastiriver|arastiralim|arastirin|arastirsana|arastirir misin|arastirir misiniz|arastirabilir misin|arastirabilir misiniz');
const nounCommand = /(?:^|[^a-z0-9])(?:web\s+)?arastirma(?:\s+isi)?\s+(?:yap|yapar|yapabilir|baslat|baslatir)(?=$|[^a-z0-9])/u;
const webCommand = /(?:^|[^a-z0-9])(?:web(?:\s*['’]?\s*(?:de|den|te|ten))?|internet(?:te|ten|\s+uzerinde)?|google(?:\s*['’]?\s*da)?)\s+(?:ara|arastir|bak|bul|sorgula|kontrol et)(?=$|[^a-z0-9])/u;
const webSearchNoun = /(?:^|[^a-z0-9])(?:web|internet|google)\s+(?:aramasi|arastirmasi)\s+(?:yap|yapar|yapabilir)(?=$|[^a-z0-9])/u;
const slash = /^\/(?:web|ara|arastir|arastirma|search|research)(?=$|[^a-z0-9])/u;

/** Explicit commands beat model selection and never become a local record action. */
export function isExplicitWebRequest(input: string): boolean {
  const text = foldWebText(input);
  if (slash.test(text) || webCommand.test(text) || webSearchNoun.test(text)) return true;
  if (/(?:^|[^a-z0-9])(?:web|internet(?:te|ten)?|google)(?=$|[^a-z0-9])/u.test(text) && /(?:^|[^a-z0-9])(?:ara|bak|bul|sorgula|kontrol et)(?=$|[^a-z0-9])/u.test(text)) return true;
  // “Notlarımda araştır” is a local record request, not permission to search the web.
  if (hasPersonalDomain(input)) return false;
  if (nounCommand.test(text)) return true;
  if (verb.test(text)) {
    // “araştırma nedir / araştırmayı öğren / araştırma yapma” is not a command.
    if (/(?:^|[^a-z0-9])(?:arastirma(?:yi|yi|nin|si)?\s+(?:nedir|ne demek|ogren|yapma)|arastirmayi\s+ogren)(?=$|[^a-z0-9])/u.test(text)) return false;
    return true;
  }
  return false;
}

const concept = /(?:^|[^a-z0-9])(?:nedir|ne demek|ne anlama gelir|kimdir|tanimi|ne ise yarar|nasil (?:calisir|olusur|hesaplanir|belirlenir|yapilir)|neden (?:olusur|olur))(?=$|[^a-z0-9])/u;
const current = /(?:^|[^a-z0-9])(?:bugun|bugunku|bugunun|simdi|su an|su anda|suan|guncel|anlik|canli|son dakika|son gelisme|son surum|son versiyon|yeni surum|yeni versiyon|yarin|yarinki|bu hafta|hafta sonu|haftasonu)(?=$|[^a-z0-9])/u;
const weatherWords = /(?:^|[^a-z0-9])(?:hava(?:\s*durum\w*)?|havadurumu|sicaklik|derece|yagmur|kar yag|ruzgar|tahmin)(?=$|[^a-z0-9])/u;
const weatherAsk = /(?:^|[^a-z0-9])(?:durum\w*|nasil|kac|ne kadar|sicak|soguk|yagmur|kar|ruzgar|tahmin|bugun|yarin|hafta|simdi|su an|suan|guncel|olacak|olur|var mi)(?=$|[^a-z0-9])/u;
const finance = /(?:^|[^a-z0-9])(?:dolar(?:i|in|ini|inin|a|dan)?|euro(?:su|sun|sunu|sunun|ya|dan)?|sterlin(?:i|in|ini|inin)?|yen|doviz|altin(?:i|in|ini|inin)?|gram altin|ons|bitcoin|btc|ethereum|kripto|coin|borsa|bist|hisse|endeks|faiz|enflasyon)(?=$|[^a-z0-9])/u;
const financeAsk = /(?:^|[^a-z0-9])(?:kac|ne kadar|fiyat|kuru|kurunu|deger|seviye|oran|yuzde|kapanis|acilis|dustu|yukseldi|ne oldu|gundem|sonuc|bugun|simdi|su an|suan|guncel)(?=$|[^a-z0-9])/u;
const price = /(?:^|[^a-z0-9])(?:fiyat\w*|kac (?:tl|lira|para)|ne kadar|ucret\w*|tutar\w*|kampanya\w*|indirim\w*|zam\w*)(?=$|[^a-z0-9])/u;
const news = /(?:^|[^a-z0-9])(?:haber\w*|gundem\w*|son dakika|son gelisme|secim sonuc\w*|mac skor\w*|puan durumu|kim kazandi|deprem\w*|trend\w*)(?=$|[^a-z0-9])/u;
const arithmetic = /\d\s*(?:[+×÷*/=]|arti|eksi|carpi|bolu)\s*\d|\d.*(?:kac eder|ne kadar eder|hesapla|karesi|karekok|karekoku|yuzdesi)/u;

export function isWeatherRequest(input: string): boolean {
  const text = foldWebText(input);
  if (/(?:uygulama|uygulamasi|uygulamayi|nasil (?:calisir|olusur)|nedir|ne demek)/u.test(text) && !current.test(text)) return false;
  return (weatherWords.test(text) && weatherAsk.test(text)) || /(?:^|[^a-z0-9])(?:hava durumu|havadurumu)(?=$|[^a-z0-9])/u.test(text);
}

/** Concrete current facts, not generic mentions such as “dolar nedir” or “bugün ne yapmalıyım”. */
export function isLiveDataRequest(input: string): boolean {
  const text = foldWebText(input);
  if (isWeatherRequest(input)) return true;
  if (arithmetic.test(text)) return false;
  if (concept.test(text) && !current.test(text)) return false;
  if (finance.test(text) && (financeAsk.test(text) || current.test(text))) return true;
  if (/(?:^|[^a-z0-9])kur(?=$|[^a-z0-9])/u.test(text) && /(?:^|[^a-z0-9])(?:kac|ne kadar|kapanis|acilis|bugun|simdi|su an|suan|guncel)(?=$|[^a-z0-9])/u.test(text)) return true;
  if (price.test(text)) return true;
  if (news.test(text) && (current.test(text) || /(?:haber|gundem|son dakika|son gelisme|skor|puan durumu|kim kazandi|deprem)/u.test(text))) return true;
  return current.test(text) && /(?:surum|versiyon|duyuruldu|aciklandi|sonuc|skor|deger|kac|ne kadar)/u.test(text);
}

const weatherStop = new Set([
  'hava', 'havadurumu', 'durum', 'durumu', 'durumunu', 'durumunda', 'nasil', 'kac', 'ne', 'kadar', 'derece', 'sicaklik', 'sicak', 'soguk', 'yagmur', 'kar', 'ruzgar', 'tahmin', 'bugun', 'bugunku', 'yarin', 'yarinki', 'hafta', 'bu', 'simdi', 'su', 'an', 'anda', 'suan', 'guncel', 'olacak', 'olur', 'var', 'mi', 'mu', 'misin', 'miyim', 'bana', 'beni', 'benim', 'lütfen', 'lutfen', 'soyle', 'soylermisin', 'söyle', 'söyler', 'icin', 'bir', 'biraz', 'ara', 'arastir', 'arastirir', 'arastirabilir', 'arastirma', 'yap', 'yapar', 'yapabilir', 'web', 'webde', 'internette', 'internet', 'google', 'da', 'de', 'te', 'ta', 've', 'ile', 'oldu', 'oluyor', 'olacakmi', 'saat', 'saatlik', 'gunluk', 'haftalik', 'bugunlerde', 'yanki', 'hey',
]);
const knownCities = new Set(('adana adiyaman afyonkarahisar agri amasya ankara antalya artvin aydin balikesir bilecik bingol bitlis bolu burdur bursa canakkale cankiri corum denizli diyarbakir edirne elazig erzincan erzurum eskisehir gaziantep giresun gumushane hakkari hatay isparta mersin istanbul izmir kars kastamonu kayseri kirklareli kirsehir kocaeli konya kutahya malatya manisa kahramanmaras mardin mugla mus nevsehir nigde ordu rize sakarya samsun siirt sinop sivas tekirdag tokat trabzon tunceli sanliurfa usak van yozgat zonguldak aksaray bayburt karaman kirikkale batman sirnak bartin ardahan igdir yalova karabuk kilis osmaniye duzce london londra paris berlin new york tokyo tokio roma rome madrid barcelona barselona dubai doha atina atenes washington chicago los angeles').split(' '));

/** A city is not inferred from GPS or from the developer/user environment. */
export function weatherLocationMentioned(input: string): boolean {
  const text = foldWebText(input);
  if ([...knownCities].some((city) => text.split(/[^a-z0-9]+/u).some((word) => word === city || word.startsWith(`${city}de`) || word.startsWith(`${city}da`) || word.startsWith(`${city}te`) || word.startsWith(`${city}ta`)))) return true;
  if (!isWeatherRequest(input)) return false;
  const candidates = text.split(/[^a-z0-9]+/u).filter((word) => word.length > 1 && !weatherStop.has(word));
  return candidates.length > 0 && candidates.length <= 3 && !candidates.some((word) => /^(?:uygulama|oner|nedir|neden|nasil|bilgi|genel|konu|haber|fiyat|kur|soru|sorusu|acikla|detay|detaylandir)/u.test(word));
}

export function isResearchDetailRequest(input: string): boolean {
  const text = foldWebText(input);
  if (isExplicitWebRequest(input)) return false;
  return /(?:^|[^a-z0-9])(?:detaylandir(?:ir|abilir|iver)?|detayli anlat|detay verir misin|detayli acikla|ayrintilandir(?:ir|abilir)?|biraz (?:daha )?ac(?:ar|ikla|iklar)?|bunu (?:biraz )?ac(?:ar|ikla|iklar)?|bunu (?:biraz )?detaylandir(?:ir|abilir)?|onu (?:biraz )?ac(?:ar|ikla|iklar)?|ikisini birlikte|ikisinin birlikte|hepsini birlikte)(?=$|[^a-z0-9])/u.test(text);
}

const researchWord = 'ara[şs]t[ıi]r(?:[ıi]r|abilir|[ıi]ver|al[ıi]m|[ıi]n|sana)?';
const researchNoun = 'ara[şs]t[ıi]rma(?:\\s+i[şs]i)?';
const prefix = new RegExp(`^(?:(?:hey\\s+)?yank[ıi][,!]?\\s+)?(?:(?:l[üu]tfen)\\s+)?(?:\\/(?:web|ara|ara[şs]t[ıi]r|ara[şs]t[ıi]rma|search|research)\\s*[:\\-]?\\s*|(?:web(?:\\s*['’]?\\s*(?:de|den|te|ten))?|internet(?:te|ten|\\s+[üu]zerinde)?|google(?:\\s*['’]?\\s*da)?)\\s+(?:ara|${researchWord}|bak|bul|sorgula|kontrol et)\\s*[:\\-]?\\s*|(?:web\\s+)?${researchNoun}\\s+(?:yap|yapar|yapabilir|ba[şs]lat|ba[şs]lat[ıi]r)\\s*[:\\-]?\\s*|${researchWord}\\s*[:\\-]?\\s*)`, 'iu');
const suffix = new RegExp(`\\s+(?:(?:l[üu]tfen)\\s+)?(?:${researchWord}(?:\\s+m[ıi]s[ıi]n|\\s+m[ıi]s[ıi]n[ıi]z)?|(?:web\\s+)?${researchNoun}\\s+(?:yap|yapar|yapabilir|ba[şs]lat|ba[şs]lat[ıi]r)(?:\\s+m[ıi]s[ıi]n|\\s+m[ıi]s[ıi]n[ıi]z)?|(?:web(?:\\s*['’]?\\s*(?:de|den|te|ten))?|internette|google(?:\\s*['’]?\\s*da)?)\\s+ara)(?:\\s+l[üu]tfen)?[.!?]*$`, 'iu');

/** Clean topic for Exa-style wrappers; preserve the original question separately in UI/history. */
export function webSearchQuery(input: string, weatherLocation = ''): string {
  let topic = input.trim().replace(/[.!?]+$/u, '').trim();
  const folded = foldWebText(topic);
  if (slash.test(folded) || isExplicitWebRequest(topic)) {
    // Keep original case/diacritics while stripping only command words.
    topic = topic.replace(prefix, '').replace(suffix, '').trim();
    if (/^(?:(?:hey\s+)?yank[ıi][,!]?\s+)?(?:web(?:\s*['’]?\s*(?:de|den|te|ten))?|internette|internet(?:te|ten)?|google(?:\s*['’]?\s*da)?)\s+/iu.test(topic)) {
      topic = topic.replace(/^(?:(?:hey\s+)?yank[ıi][,!]?\s+)?(?:web(?:\s*['’]?\s*(?:de|den|te|ten))?|internette|internet(?:te|ten)?|google(?:\s*['’]?\s*da)?)\s+/iu, '').replace(/\s+(?:ara|bak|bul|sorgula|kontrol et)(?:\s+l[üu]tfen)?[.!?]*$/iu, '').trim();
    }
    // The Turkish suffix may be attached to the topic (e.g. “doları araştır”).
    topic = topic.replace(/\s+(?:araştır|arastir)(?:ır|ir|abilir|ıver|iver|alım|alim|ın|in|sana)?(?:\s+mısın|\s+misin|\s+mısınız|\s+misiniz)?[.!?]*$/iu, '').trim();
    topic = topic.replace(/\s+i[çc]in$/iu, '').trim();
  }
  if (!topic || /^(?:araştır|arastir|araştırma|arastirma|web|internet|google|ara|search|research)[.!?]*$/iu.test(topic)) return '';
  if (isWeatherRequest(topic) && !weatherLocationMentioned(topic) && weatherLocation.trim()) topic = `${topic} ${weatherLocation.trim().slice(0, 80)}`;
  return topic.slice(0, 500).trim();
}

export type WebResponseIssue = 'empty' | 'refusal' | 'no-source';

/** Refusals are not successful searches; live numeric facts need a source link. */
export function webResponseIssue(text: string, liveFact = false): WebResponseIssue | null {
  const value = text.trim();
  if (!value) return 'empty';
  const folded = foldWebText(value);
  const refusal = /(?:canli|gercek zamanli|guncel|anlik|su an).{0,45}(?:erisemiyorum|erisemem|eri?simim yok|bilemiyorum|bilmiyorum|dogrulayamiyorum|dogrulayamadim|saglayamiyorum|saglayamam|veremem|sahip degilim|veri(?:ye)? ulasamiyorum)|(?:web|internet|internete|arama|arastirma).{0,35}(?:yapamiyorum|yapamam|eri?simim yok|kullanamiyorum)|(?:tam )?tahmin yapamam|(?:sonuc|kaynak) (?:bulunamadi|bulamadim)|(?:i (?:can't|cannot)|unable to) (?:browse|access|search)|no (?:web|internet) access/u.test(folded);
  if (refusal) return 'refusal';
  if (liveFact && extractSources(value).length === 0) return 'no-source';
  return null;
}

export function webFailureMessage(issue: WebResponseIssue): string {
  if (issue === 'empty') return 'Web araştırması boş sonuç döndürdü. Tekrar deneyebilirsin.';
  if (issue === 'refusal') return 'Web araştırması canlı kaynak doğrulayamadı. Sonuç uydurmadım; tekrar deneyebilirsin.';
  return 'Web araştırması kaynak bağlantısı döndürmedi. Güncel değeri doğrulayamadım; tekrar deneyebilirsin.';
}
