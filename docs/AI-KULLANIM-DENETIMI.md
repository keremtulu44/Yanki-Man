# AI kullanım denetimi

Bu belge mevcut uygulamanın davranışını ve sınırlarını anlatır. Testler yerel/sahte sağlayıcılarla yapılır; gerçek sağlayıcının web erişimini veya model yanıtlarının doğruluğunu kanıtlamaz.

## Giriş yolları ve veriler

| Yol | Modele giden bilgi | Sonuç/işlem sınırı |
| --- | --- | --- |
| Sohbet ve sesli sohbet | Son konuşmalar; gerektiğinde ilgili hafıza, yerel kayıt/görev, hatırlatıcı, takip, rutin ve yüklenmiş araştırmadan sınırlı seçim. Ayrıntılar `AI-BAGLAM-VE-EDGE-TTS.md` içinde. | Otomatik yönlendirme kurallıdır; her doğal dil isteğini tanıması veya tüm kayıtları seçmesi garanti değildir. Medya ve bazı yerel komutlar AI gerektirmez. |
| Kayıt asistanı | İstek ve eylem için seçilen kayıt/sohbet bağlamı. | Uygulamanın tanımladığı araçlar ve doğrulama geçerlidir. Onay gereken yazma işlemleri kullanıcı onayı ister; başarısız veya belirsiz yol sohbet modeline aktarılarak başarılıymış gibi gösterilmez. |
| Detaylandırma | Orijinal soru ve önceki yanıtın yanında sınırlı sohbet/kişisel bağlam. | Yeni açıklama üretilir, işlem yapılmaz. |
| Seçili araştırmayı sohbette sor | Kartın konusu ve en fazla 6000 karakterlik sonuç, açıkça önceki ve doğrulanmamış veri olarak. | Kart içeriği yerel komut veya yazma onayı olarak çalıştırılmaz; yoğunluk nedeniyle sıraya alınırsa seçili içerik de taşınır. |
| Araştırma | Konu web modeline; dönen metnin sınırlandırılmış hali ve konu sentez modeline gönderilir. | Web aşaması başarısızsa iş hata verir ve sentez başlatılmaz. Bağlantı çıkarılması bağlantının varlığını, içeriğini veya iddiaları doğrulamaz. Sağlayıcının `web` modelinin gerçekten web erişimi olup olmadığı ayrıca doğrulanmalıdır. |
| Gözlemci | Web takip konusu web modeline, sınırdaki karşılaştırmada eski ve yeni yanıtın sınırlı parçaları hızlı modele gider. | Hata bir ölçüm sayılmaz; eski değer korunur, değişim bildirimi gönderilmez. Telegram/bildirim/custom kaynağı uygulamada henüz desteklenmez. Metin benzerliği ve model kararları gerçek değişimin güvenilir ölçümü değildir. |
| Rutin özeti | Son sohbetlerden ve hafızadan sınırlı seçim, rutin adı ve özet isteği. | Özet dış AI sağlayıcısına gider. Rutin adımlarından herhangi biri hata verirse elle çalıştırma başarı bildirimi yerine hata gösterir; önceki başarılı adımlar geri alınmaz. |
| Bildirim özeti | Uygulamada bulunan seçili bildirimler, sınırlandırılarak. | Diğer uygulamaların gerçek bildirimlerini okuyan native dinleyici bu sürümde yoktur; mevcut örnekler demo olabilir. |
| Telegram | Yalnızca yapılandırılmış sohbet kimliğinden gelen yazılı mesaj, sohbetle aynı niyet tabanlı sınırlı kişisel bağlama erişebilir. | Salt sohbet yoludur; kontrollü kayıt yazma/onay araçlarını çalıştırmaz. Bir grup kimliği seçilirse gruptaki üyeler aynı yetkili sohbeti paylaşır: kişisel veriler için özel sohbet kullanın. Bot anahtarını gizli tutun. Bu kimlik kontrolü bireysel grup üyesi kimlik doğrulaması değildir. |

## Ağ ve güvenilirlik

- `web` isteği başarısız olduğunda `fleet` modeline sessiz geçiş yoktur. Diğer model zincirlerinde sunucu/limit gibi geçici hatalarda yedek denenebilir; istemci, başarıyla yanıtlanan **istek modeli adını** taşır. Bu ad sağlayıcının arka planda fiilen kullandığı modeli kanıtlamaz.
- SSE son satırı işlenir. Bir tamamlanma sinyali gelmeden veya hata/zaman aşımıyla kesilen akış başarı sayılmaz. Ekrana parça verildikten sonra model değiştirip yeni yanıtla karıştırılmaz. Bazı uyumsuz sağlayıcıların tamamlanma sinyali göndermeyen akışları bu nedenle reddedilebilir.
- Önceden iptal edilmiş istek gönderilmez; kimlik doğrulama ve diğer kalıcı HTTP hataları için tekrar veya model değişimi yapılmaz. İsteklerin her biri ağ gecikmesi, servis kotası ve sağlayıcı hata biçimlerinden etkilenebilir.
- Bağlantıların doğrulanması, sağlayıcının canlı arama yaptığına dair kanıt, ayrı kaynakların gerçekten incelenmesi ve model halüsinasyonlarının önlenmesi bu uygulamada garanti değildir.
- API çağrıları kişisel içerikleri seçilen sunucuya gönderir. Etiketler kategori bilgisidir, tam veri erişim kaydı veya mahremiyet garantisi değildir. Sağlayıcı yapılandırmasına ve veri politikalarına dikkat edin.
- Güvenilmeyen içerik işaretlenip sınırlandırılır; bu, istem enjeksiyonuna karşı kesin koruma değildir. Model çıktısı bağımsız olarak doğru veya güvenli kabul edilmemelidir.
- Çevrimdışıyken yerel komutların bir kısmı kullanılabilir; AI, web araştırması ve web takip kontrolü bağlantı ister.

## Doğrulama

`npm run test:all` mevcut birim/integrasyon testlerini ve `test:personal-context`, `test:api-ai`, `test:telegram-ai`, `test:ai-workflows` testlerini içerir. Kişisel bağlam testleri gerçek SQLite ve sahte mobil adaptör kullanır; API, Telegram, XHR, bildirim ve araştırma sınırları mock'lanır. Bunlar gerçek API, Android APK veya fiziksel cihaz denemesi değildir. `npx tsc --noEmit` tür denetler; `expo export --platform android` JS paketlemesini kontrol eder, APK üretmez.
