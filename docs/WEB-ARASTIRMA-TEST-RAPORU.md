# Yankı — web/araştırma yönlendirme ve TTS raporu

**Tarih:** 14 Aralık 2026

**Dal:** `arena/acb01985-yanki-man`

**Uygulama:** Yankı v1.3.1, Android `com.yanki.app`, `versionCode` 8

**Çalıştırma:** `npm run test:web-routing` (20 senaryo; `npm run test:all` içine de eklendi).

## Kapsam ve sınır

- Gerçek `askYankiSmart` → `resolveModel` → `webSearchQuery` → `speechForReply` akışı çalıştırıldı. API, sohbet geçmişi ve hafıza yalnız testte mock’landı; istek gövdesi ve model alias’ı assert edildi. API istemcisinin JSON, kaynak çıkarımı, fallback ve akış davranışı ayrı `npm run test:api-ai` testinde doğrulandı.
- `web` sütunu uygulamanın API’ye gönderdiği alias’tır; sağlayıcının arka uçta hangi fiziksel modeli kullandığı bu testte iddia edilmez. `local` API isteği gönderilmediği anlamına gelir; Türkiye saati `Europe/Istanbul` kullanılır ve test saati sabitlenmiştir.
- Fiyat/hava/haber ve araştırma metinleri **mock yanıtlarıdır; gerçek güncel değer değildir**. `example.org` kaynakları yalnız test fixtures’ıdır, gerçek kaynak iddiası değildir. Bu çalışma ortamının izinli dış ağ listesinde ApiWrapper’ın uygulama sunucusu yoktur; gerçek sağlayıcıya istek, gerçek Exa verisi ve cihaz TTS dinlemesi bu raporda doğrulanmış sayılmaz.
- TTS sütunu gerçek motorun çıktısı değil, uygulamanın motora geçirdiği filtrelenmiş metindir. `speechForReply` aynı filtreyi otomatik seslendirme ve elle “Dinle” için kullanır. Ekran metni kaynakları korur; ses metni bunları kaldırır.

## 20 senaryo

| # | İstek | Rota / API alias | Ekran (mock) | TTS’ye geçen metin | Filtre / kontrol |
|---|---|---|---|---|---|
| 1 | `saat kaç?` | `local` / API yok | Saat 14:30 (Türkiye saati). | Saat 14:30 (Türkiye saati). | Sabit test zamanı: 14.12.2026 11:30 UTC; API yok. |
| 2 | `bugünün tarihi ne?` | `local` / API yok | Bugün 14 Aralık 2026 Pazartesi. | Bugün 14 Aralık 2026 Pazartesi. | Türkiye takvimi; API yok. |
| 3 | `hava durumu Kayseri` | `web` / `web` | Kayseri’de 4 °C, parçalı bulutlu. [1](https://example.org/mgm) / `## Kaynaklar` / [MGM](https://example.org/mgm) | Kayseri’de 4 santigrat derece, parçalı bulutlu. | URL, atıf, kaynak başlığı/listesi; şehir sorguda korunur. |
| 4 | `Araştır: Kayseri’de yarın hava nasıl?` | `web` / `web` | Kayseri’de yarın yağmur bekleniyor. [1](https://example.org/forecast) / `## Kaynaklar` / [MGM](https://example.org/forecast) | Kayseri’de yarın yağmur bekleniyor. | `Araştır:` komutu ve soru işareti temizlenir; URL/listeler okunmaz. |
| 5 | `Kayseri hava durumunu araştırır mısın?` | `web` / `web` | Kayseri’de 4 °C. [1](https://example.org/mgm) / `## Kaynaklar` / [MGM](https://example.org/mgm) | Kayseri’de 4 santigrat derece. | Türkçe `araştırır mısın` ve soru eki; `web` çağrısı. |
| 6 | `Kayseri hava durumu için araştırma yap` | `web` / `web` | Kayseri’de hava açık. [1](https://example.org/mgm) / `## Kaynaklar` / [MGM](https://example.org/mgm) | Kayseri’de hava açık. | Manuel `fast` seçili olsa da açık araştırma `web`’i kullanır. |
| 7 | `dolar kaç TL?` | `web` / `web` | Dolar 42,35 TL. [1](https://example.org/tcmb) / `Kaynaklar:` / https://example.org/tcmb | Dolar 42,35 lira. | URL, atıf ve kaynak listesi kaldırılır; TL → lira. |
| 8 | `euro kuru bugün ne kadar?` | `web` / `web` | Euro 45,10 TL. / `Kaynak: https://example.org/ecb` | Euro 45,10 lira. | Tek satır kaynak ve URL kaldırılır. |
| 9 | `iPhone 15 fiyatı ne kadar?` | `web` / `web` | iPhone 15 fiyatı 29.999 ₺. / `Sources` / https://example.org/store | iPhone 15 fiyatı 29.999 lira. | İngilizce kaynak başlığı ve URL; ₺ → lira. |
| 10 | `bugün Türkiye’de son dakika haberleri` | `web` / `web` | Güncel haber özeti hazır. / `## References` / https://example.org/news | Güncel haber özeti hazır. | İngilizce `References` ve URL okunmaz. |
| 11 | `Yapay zekâ trendlerini araştır` | `web` / `web` | Üç trend öne çıkıyor. / `## Kaynaklar` / https://example.org/ai | Üç trend öne çıkıyor. | Sondaki araştır komutu ayrılır; kaynak listesi kaldırılır. |
| 12 | `internette Kuantum bilgisayar nedir ara` | `web` / `web` | Kuantum bilgisayar, kübit kullanır. / `Kaynak: https://example.org/quantum` | Kuantum bilgisayar, kübit kullanır. | `internette … ara` açık web komutudur; sorgu `Kuantum bilgisayar nedir`. |
| 13 | `Dolar nedir?` | `quick` / `fast` | Dolar, ABD para birimidir. | Dolar, ABD para birimidir. | Kavram tanımı; web yok. |
| 14 | `Hava nasıl oluşur?` | `quick` / `fast` | Hava, gazlardan oluşan bir karışımdır. | Hava, gazlardan oluşan bir karışımdır. | Hava oluşumu kavramı; hava durumu değildir. |
| 15 | `12 çarpı 8 kaç eder?` | `quick` / `fast` | 96. | 96. | Matematik; web yok. |
| 16 | `2 + 2 kaç eder?` | `quick` / `fast` | 2 + 2 = 4. | 2 artı 2 eşittir 4. | Ekran sembolleri korur; TTS sembolleri söyler. |
| 17 | `Fotosentez nedir?` | `quick` / `fast` | Fotosentez, bitkilerin ışıkla besin üretmesidir. | Fotosentez, bitkilerin ışıkla besin üretmesidir. | Genel bilgi; web yok. |
| 18 | `Yapay zekâ trendlerini detaylı analiz et` | `deep` / `deep` | Özet: üç ana trend var. | Özet: üç ana trend var. | Açık araştırma komutu yok; analiz `deep`. |
| 19 | `React Native fetch hatası alıyorum` | `code` / `code` | Hata mesajını paylaş. / ` ```js ` / `fetch(url)` / ` ``` ` | Hata mesajını paylaş. | Kod bloğu TTS’te okunmaz. |
| 20 | `Bugün ne yapmalıyım?` | `personal` / `fleet` | Önce bekleyen işlerini kontrol et. | Önce bekleyen işlerini kontrol et. | Kişisel plan; `bugün` kelimesi tek başına web açmaz. |

Tabloda `/` satır ayrımıdır. Kod ve URL’ler ekranda kalır. Kaynak linkleri güvenli URL kontrolünden geçer; bir URL’nin bulunması iddianın bağımsız doğrulandığı anlamına gelmez.

## Ek doğrulamalar

- Hava şehri yoksa `Hangi şehir için hava durumunu araştırayım?`; sabit şehir tercihi varsa sorguya eklenir; yoksa API çağrılmaz. Sonraki `Kayseri` yanıtı tekrar `web` çağrısına dönüşür.
- Açık `araştır` ve `/ara` konu olmadan `Neyi araştırmamı istersin?`; API çağrılmaz. Önceki konudan `bunu araştır` çözülür; geçmiş yoksa `Hangi konuyu araştırmamı istersin?`.
- Seçili araştırma bağlamında `bunu biraz daha detaylandırır mısın`: `fleet`, yeni web araması yok; önceki sorgu/sonuç/kaynak/zaman kullanılır. Yeni açık araştırma veya yeni canlı veri isteği önceki bağlamı kullanmaz.
- `notlarımda araştır`: kişisel yerel rota; `hatırlatıcı kur`: canlı finans sinyali değildir. `2 artı 2 ne kadar eder?`: matematik; `ne kadar` fiyat sinyali sayılmaz.
- Web boş yanıt, `Tam tahmin yapamam`/`Güncel veriye erişimim yok` türü ret ve canlı değerde kaynak yoksa hata; offline modele düşmez. Genel sohbet araştırmasında kaynak yoksa açık `bağımsız doğrulanmadı` uyarısı eklenir; kalıcı araştırma işinde kaynak yoksa `deep` sentezine geçmeden hata döner. Gözlemci metin retlerini de ölçüm olarak kaydetmez.
- API mock’ları: `web` için `stream:false`, tam JSON; `onDelta` bir kez tamamlanmış cevapla çağrılır. OpenAI `citations` ve Exa `results` biçimi desteklenir. `web` 503 sonrasında yalnız `web` denenir; `deep` 503 sonrasında `fleet` fallback’u ayrı doğrulanır.
- TTS: kaynak başlığı/listesi (aynı satırda `Kaynak: URL` dahil), URL, Markdown link atıfı, tablo, kod bloğu, tek başına JSON, e-posta ve atıf işaretleri kaldırılır. `%`, `°C`, `TL/₺` ve temel matematik sembolleri konuşma diline çevrilir; uzun araştırma sesinde cümle sınırına yakın kesilerek `Devamı ekranda.` eklenir.

## Yeniden üretme

```bash
npm ci
npm run test:web-routing
npm run test:api-ai
npm run test:all
npx tsc --noEmit
npx expo export --platform android
```
