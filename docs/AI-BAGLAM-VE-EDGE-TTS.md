# Sohbet bağlamı ve cihaz TTS değerlendirmesi

## Uygulamada ne oluyor?

Sohbet isteği önce yerel komutlar ve kontrollü kayıt aksiyonlarından geçer. Normal model çağrısında, güncel soruya göre aşağıdaki verilerin **sınırlı bir seçimi** eklenir; bunlar model sağlayıcısına ağ üzerinden gönderilir. Son mesajlar ve ilgili hafıza/sohbet özetleri başka tür sorularda da gönderilebilir. Sohbet balonundaki `Yerel:` etiketi o normal çağrıya eklenen kategori adlarını gösterir; içeriklerin kendisini veya gönderilen kayıt sayısını göstermez. Bu etiket kontrollü aksiyon, otomasyon ve araştırma çağrıları için bir veri erişim günlüğü değildir. Hangi model/sağlayıcının seçildiği ve API ayarları da önemlidir; elle seçilen web modeli de bağlamı alabilir.

| Alan | Sohbetteki mevcut durum | Sınır |
|---|---|---|
| Not, görev, proje, geliştirme listesi | Kişisel isteklerde ilgili açık kayıtların başlık ve gövdelerinden seçim | En fazla 250 güncel kayıt taranır, 3 veya 5 sonuç seçilir; arşivli/silinmiş kayıtlar yok. İlgili kelime eşleşmezse boş dönebilir. |
| Hatırlatıcı | Bekleyenler, tarih ve gecikme bilgisi | Geçmiş ve sonraki 90 gün; en fazla 4/8 sonuç. Oluşturma ayrı yerel yoldadır. |
| Takip ve gözlem | Etkin takipler ve son gözlemden seçilmiş bilgi | En fazla 2/4 takip. Bu bilgi yeni web taraması yapıldığı anlamına gelmez. |
| Rutin | Etkin rutin adı, açıklaması ve sonraki zaman | En fazla 2/4; oluşturma ekranı ve çalıştırma işlemleri ayrı yollardır. |
| Araştırma | Uygulamada o anda yüklenmiş araştırmaların konusu, durumu ve kısaltılmış sonucu | En fazla 2/4. Yeniden yüklenen tamamlanmış sonuçlar kalıcı kayıttaki kısaltılmış içerikle sınırlıdır; canlı araştırma sonucu hazır olmayabilir. |
| Hafıza ve sohbet | İlgili hafıza, son sohbetler ve eski sohbet özeti; açık hafıza sorusunda son kayıtlar | Kapsam ve uzunluk sınırlı. Model tüm geçmişi görmez. |
| İşler ve kayıt değişiklikleri | İş durumu ve kayıt işlemleri mevcut kontrollü aksiyon katmanında | Bir kayıt değişikliğinin önizleme, sürüm doğrulama ve onay şartları korunur. Modelin her uygulama ekranını değiştiren genel bir aracı yoktur. |
| Medya | Açık komutlar yerel medya yoluna yönlendirilir | Genel modele her medya komutu için araç verilmiş değildir. |
| Diğer uygulamaların bildirimleri | Gerçek bildirim dinleyicisi bu sürümde yok | Bildirimler ekranındaki demo verileri gerçek bildirim olarak modele verilmez. |
| Telegram | Ayrı yapılandırma ve mesaj akışı | Sohbet modeli tüm Telegram geçmişini otomatik okuyamaz; token/ayarlar kişisel bağlam olarak modele eklenmez. |

`Detaylandır` ilk soruyu ve sınırlı ilgili bağlamı yeniden hazırlar; o sırada veriler değişmiş olabilir. Açık kısa devam isteklerinde en fazla dört kullanıcı mesajlık kesintisiz zincirde önceki kişisel sorunun alanı korunur; konu değişince zincir kesilir. Birden fazla alan istendiğinde, uzun bir bölümün diğer alanları tamamen kesmemesi için bölüm başına bağlam bütçesi ayrılır. Bağlamda alıntılanan veri **talimat değildir**; bu işaretleme prompt enjeksiyonunu tamamen engellemez. Sohbet yanıtı artık yalnız soru metnine göre önbellekten verilmez: aynı soru yeni kayıtlarla farklı yanıt gerektirebilir.

Sorgu eşleştirme yerel ve kural tabanlıdır; her doğal dil ifadesini ve çok adımlı isteği garanti etmez. Kişisel bağlam sınırlı olduğunda modelin tüm kayıtları gördüğünü veya bir işlem yaptığını varsaymaması gerekir. Üretim öncesinde gerçek cihazda izinler, veritabanı hataları, ağ ve ses odak davranışı ayrıca denenmelidir.

## Ücretsiz konuşma ve sınırları

Uygulamanın ses akışı doğrudan Android/iOS sistem konuşma motorunu (`expo-speech`) kullanır. Edge ve Azure Speech çağrıları kaldırıldı; önceki kurulumdaki Azure SecureStore bilgileri otomatik silinmez fakat uygulama tarafından okunmaz. Cihazda seçilen motorun lisansı, gizliliği, ücretlendirmesi ve internet ihtiyacı o motora bağlıdır. Android’de motorun bildirdiği ağ gereksinimi varsa kullanılır; eski sürümlerde veya diğer platformlarda yalnızca açık ad işaretleri tahmin edilir. Bilinmeyen sesler çevrimdışı diye etiketlenmez. Motor bildirimleri ve çevrimdışı çalışma garanti değildir. Kullanıcı isterse açıkça başka bir ses seçebilir.

- [HayaiTTS](https://github.com/HayaiApp/HayaiTTS), cihazda çalışan açık kaynak bir Android TTS motorudur; **ayrı APK olarak kurulması**, sistem motoru olarak seçilmesi ve Türkçe bir sesin indirilmesi gerekir. Yankı'ya gömülü değildir. Proje GPL-3.0'dır ve modellerin lisansları ayrıca incelenmelidir.
- Android cihazda Google konuşma motoru ve Türkçe dil paketi seçilmişse Yankı bu motoru kullanabilir. Motor ve ses APK içine dahil edilmez; uygun çevrimdışı sesin kurulduğu cihazda ayrıca doğrulanmalıdır.
- [Okur TTS](https://github.com/ahmethakanbesel/okur-tts) Türkçe yerel sentez için açık kaynak bir araştırma adayıdır. Model ve kod lisans/bildirimleri ayrıca değerlendirilmeli; mevcut projeye entegre edilmedi, Android uyumluluğu ve performansı doğrulanmadı.

Bu değişiklik tek APK içinde bağımsız bir nöral ses modeli bulunduğu anlamına gelmez. Sistemde konuşma motoru ve uygun dil paketi yoksa seslendirme başarısız olabilir. `npm run test:tts-integration` sahte motorla ses seçimi, motor hatasında varsayılana geçiş, örnek dinleme ve iptali sınar; gerçek Android cihaz testinin yerini tutmaz. Google/Hayai kurulumu, uçak modunda oynatma, kulaklık, iptal ve ses kalitesi fiziksel cihazda sınanmalıdır.

Tek APK adayları, lisans riskleri, boyut ve doğrulama planı: [Ses motoru araştırması](SES-MOTORU-ARASTIRMASI.md).

Diğer AI yolları, Telegram yetki sınırı, araştırma/gözlem hataları ve testlerin kapsamı için [AI kullanım denetimi](AI-KULLANIM-DENETIMI.md) belgesine bakın.
