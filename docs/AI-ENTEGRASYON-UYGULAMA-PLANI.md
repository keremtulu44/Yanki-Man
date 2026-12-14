# Yankı — AI entegrasyonu uygulama planı

**Tarih:** 13 Aralık 2026  
**Belge türü:** Kod tabanı incelenerek hazırlanmış uygulama planı  
**Durum:** Plan; bu belge tek başına özelliklerin uygulanmış olduğu anlamına gelmez.

> Plan, mevcut dosyaları ve kullanıcıyla netleşen ürün tercihlerini ayırır. Android arka planı, HayaiTTS, alarm teslimi, mikrofon ve medya davranışı fiziksel cihaz testi olmadan “çalışıyor” kabul edilmeyecek.

## Uygulama takibi

Bu tablo kod tabanındaki kanıtlanabilir ilerlemeyi gösterir; “kısmi” satırların kabul ölçütü tamamlanmış sayılmaz. Cihaz gerektiren adımlar yalnız gerçek cihaz denemesiyle kapatılabilir.

| Faz | Durum | Kalan başlıca işler |
|---|---|---|
| 0 — Uygulanabilirlik | **Cihazda bekliyor** | HayaiTTS/Google seçimi, arka plan AI, medya oturumu ve headset davranışı gerçek Android cihazda ölçülmedi. |
| 1 — Yetenek sözleşmesi | **Kısmi** | Kayıt/backlog ile hatırlatıcı, kalıcı araştırma, gözlemci ve rutin artık aynı katalog/sonuç sözleşmesinde; şema, DB teyidi ve istek kimliği testli. Genel çoklu niyet ve uçtan uca cihaz kabulü açık. |
| 2 — Ses/karşılama | **Yazılım akışı kısmi** | Yerel cümle/hitap ayarı, örnek dinletme, karşılama-önce-dinleme ve iptal/TTS hata kapıları var. Motor önceliği ve cihaz kabul testleri açık. |
| 3 — Notlar | **Güvenli temel var** | Kalıcı ID, tek kayıt gövdesi, sürümlü/idempotent doğrudan not işlemleri ve belirsizlik kapıları testli. Büyük not kümelerinde sayfalama ve tüm uçtan uca devam diyalogları açık. |
| 4 — Hatırlatıcılar | **Yerel akış kısmi** | Zaman/konu netleştirmesi, kayıt-önce-bildirim, istek kimliği ve hata ayrımı eklendi. Vade anında AI ve genel arka plan sesli sohbet cihaz/altyapı kapısına bağlı. |
| 5 — Araştırma | **Sohbet akışı ve kalıcı derin araştırma mevcut; cihaz testi açık** | Açık araştırma rotası URL’leri ayrıştırır, güvenli bağlantıları sohbet balonunda gösterir, kısa TTS yanıtını URL’lerden arındırır; Detaylandır seçili sorgu/cevap/kaynak/zaman bağlamını yeniden kullanır ve web araması başlatmaz. Bağlantılar doğrulanmamış veri olarak etiketlenir. |
| 6 — Gözlemci | **Sayısal eşik çekirdeği eklendi; teslim kısmi** | v4 migration, 30 dk altını reddetme, ardışık interval/eşik netleştirmesi, kaynak/zaman alanlı sayısal ölçüm, iki yönlü eşik ve son bildirim baseline’ı var; kurulum artık yetenek sözleşmesi ve kalıcı ID kullanıyor. Kaynak sağlayıcısının doğruluğu, UI’da bağlantı ve güvenli ses/medya/headset orkestrasyonu açık. |
| 7 — Rutinler | **Kısmi altyapı** | UI/sohbet eksik alanları soruyor; bildirim ve kulaklıkta sesli teslim seçiliyor, doğrulanamayan özel çıkışta bildirim yedeği kullanılıyor. Hava kaynağı/konum kararı ve gerçek cihazda teslim doğrulaması açık. |
| 8 — Release/kapsam | **Kısmi** | Kalıcı kişisel hafıza yalnız açık tetikle yazılıyor; otomatik sohbet özeti artık kişisel hafızaya kopyalanmıyor. Android Expo bundle export bu turda geçti; imzalı APK/gerçek cihaz kabulü ve eski görev/proje verisi envanteri sürüyor. |

**İlerleme notu:** Faz 1’in ilk dilimi olarak `lib/capabilities.ts` ile kayıt/backlog allowlist’i, şema doğrulaması ve standart sonuç eklendi; rutin sonuçları strict DB güncellemesiyle saklanır. Faz 5’te açık araştırma yanıtı için kaynak URL’leri sohbet içinde güvenli bağlantı olarak gösterilir; TTS URL’leri okumaz; Detaylandır seçili araştırma bağlamını taşır ve yeniden aramaz. Faz 8’de otomatik sohbet özeti kişisel hafızaya kopyalanmaz; yalnız açık “hatırla/unutma” talimatları hafıza kaydı oluşturur. Bu yazılım kontrolleri gerçek cihaz/ürün kabul testlerinin yerine geçmez.

**Son inceleme:** Rutinlerde kapalı veya başarısız TTS ve bilinmeyen eylemler artık başarı olarak kaydedilmez; tanınan hava/kıyafet özeti talepleri hava kaynağı ve konumu tanımlanıncaya kadar kişisel bağlam okunmadan hata verir. Bu anahtar sözcük tabanlı koruma tüm ifade biçimlerini kapsayan bir hava rutini uygulaması değildir. Gözlemci ölçümlerinde geçersiz tarih aralığı ve kimlik bilgisi içeren ya da kesilmesi gerekecek kaynak URL’leri reddedilir. `test:all`, TypeScript ve Android Expo export geçti; bunlar cihaz testinin yerine geçmez. Diğer fazlar yukarıdaki durumlarıyla açık kalır.

**Devam çalışması:** Tekil ‘detaylandır’ son araştırma bağlamını kullanır; iki yakın araştırmaya ‘ikisini birlikte’ denirse iki bağlam birleştirilir, ikinci bağlam yoksa netleştirme istenir. Devam turu yalnız önceki web modeli nedeniyle yeni arama açmaz; seçili web modeliyle detay turu da web dışı yürütülür. Not yazma hedefi önceki asistan metniyle yetkilendirilmez. Hatırlatıcı zaman ayrıştırıcısı gün bölümü ve geçersiz saatleri kontrol eder. Sohbet bağlantıları için HTTP(S) ve kullanıcı bilgisi içermeme kontrolü eklendi. Gözlemcinin rotası doğrulanmamış otomatik TTS yolu, uyarının yanlışlıkla hoparlörden duyulmasını önlemek için kapatıldı; mevcut sistem bildirimi korunuyor. Mevcut eşik baseline’ı bildirim denemesine dayanır, son sesli teslim baseline’ı olarak kabul edilmez. Bu gelişmeler henüz açık olan fazları veya cihaz kapısını kapatmaz.

**Gözlemci bildirim hatası düzeltmesi:** Sistem bildirimini planlama çağrısı hata verirse sayısal eşiğin önceki referansı korunur ve sonraki kontrolde eşik yeniden değerlendirilir. Planlama çağrısının başarılı dönmesi, bildirimin gerçekten gösterildiği veya sesli teslim edildiği anlamına gelmez. Bildirim planlaması ile DB güncellemesi atomik değildir; DB hatasında yinelenen bildirim olasılığı ve gerçek sesli teslim baseline’ı hâlâ açıktır.

**Rutin güvenliği devamı:** Özet eylemi sohbet/hafızayı ancak rutin oluşturma ekranında açık izin seçildiyse okur ve AI hizmetine gönderir. Eski ve varsayılan özet rutinleri korunur fakat bu izinleri bulunmadığından güvenli biçimde hata verir; izinli bir özet için yeni rutin oluşturulabilir. Hava koruması izin verilse de geçerlidir. Araştırma başlatılması tamamlanma değil kısmi/bekleyen durum olarak kaydedilir; araştırma bitince rutin durumunu otomatik güncelleme henüz yoktur. Rutin kayıt hatası artık başarı gibi sunulmaz; 00:00 için bir sonraki çalışma hesabındaki 20:00 hatası düzeltildi. `test:all`, TypeScript ve Android Expo export geçti; fiziksel cihaz testi yerine geçmez.

**Hatırlatıcı ve araştırma devamı:** Native erteleme JS'e aktarıldığında yeni vade kaydedilir, sistem bildirimi yeniden planlanır ve yeni kimlik kaydedilmeden eski bildirim iptal edilmez. Aynı ertelemenin tekrar işlenmesi zaten kayıtlı alarmı yinelemez; izin/planlama veya DB hatası işlem dosyasını yeniden deneme için bırakır. Bu, servis kapalıyken bildirim yedeğini korumayı hedefler; native dosya eşzamanlı yazımı, alarm teslimi ve ses/cihaz testi hâlâ açıktır. Araştırmada boş web sonucu veya boş sentez başarı sayılmaz; eşzamanlı başlayan işlerin RAM kimliklerine rastgele ek kondu. Bu değişiklikler vade anında AI sohbetini veya fiziksel cihaz kabulünü tamamlamaz.

**Faz 1 ve rutin/hatırlatıcı entegrasyonu (14 Aralık 2026):** `lib/feature-capabilities.ts` ve `lib/feature-runners.ts` hatırlatıcı, kalıcı araştırma, gözlemci ve rutini katalog/çalıştırıcıya bağladı. Tarih, birim, izin ve kaydedilen kayıt doğrulanıyor; aynı istek kimliği tekrarlandığında mevcut sonuç yeniden kullanılıyor, farklı parametre reddediliyor. Normal “araştır X” sohbet/web yolunda kalıyor; yalnız açık “araştırma işi başlat” kalıcı iş açıyor. Sohbet ve ekranlardan hatırlatıcı/rutin kurulumları aynı adaptörleri kullanıyor; eksik hatırlatıcı konusu/zamanı ve rutin içeriği/zamanı/teslimi ayrı ayrı soruluyor. v6 migrasyonu hatırlatıcı zaman dilimi/teslimini ve rutin teslimini kaydediyor; eski boş tercihler korunuyor. Rutin sesli teslimi yalnız taze native kalp atışıyla açıkça özel çıkış doğrulandığında TTS’e gider; bilinmeyen/eskimiş çıkış, genel Bluetooth A2DP veya kapalı TTS’te bildirim yedeği kullanılır. Hava rutini kişisel bağlam okumadan açık hata verir; hava kaynağı ve konum hâlâ belirlenmedi. `npm run test:all`, `npx tsc --noEmit`, Android Expo export ve 34 native patch kontrolü geçti. Bu kontroller gerçek Android cihazda HayaiTTS/Google, arka plan AI, medya ve alarm teslimini doğrulamaz; JDK/Android SDK yokluğunda APK derlenmedi.

## 1. Hedef

Yankı; kulaklıktan tetiklenen, konuşma bağlamını koruyan, uygulamanın gerçek verilerine erişebilen ve istenen işi sonucu doğrulayarak tamamlayan kişisel asistan olmalı.

Temel döngü:

```text
kulaklık / metin
  → kişisel kısa karşılama
  → mikrofon ve STT
  → niyet + yapılandırılmış yetenek isteği
  → uygulamanın doğrulaması ve gerçek veri/işlemi
  → sonucun AI'a geri verilmesi
  → kısa, doğal yanıt + TTS
  → 5 saniyelik devam penceresi; sessizlikte mikrofonu kapat
```

**Sorumluluk ayrımı:** AI niyeti, gerekli alanları ve doğal dili belirler. Uygulama veritabanını okur/yazar, zamanlamayı yapar, izinleri kontrol eder ve işlem sonucunu doğrular. Model çıktısı tek başına gerçek işlem sayılmaz.

## 2. Dosya incelemesinden görülen mevcut temel

| Alan | Mevcut kod | Plan açısından sonucu |
|---|---|---|
| Ses girişi | `lib/speech.ts`, `lib/speech-start-gate.ts`, `lib/voice-session.ts`; `app/index.tsx` içinde `listenOnce` / ses oturumu | STT ve sınırlı takip penceresi var. Başlangıçta tanıyıcı hazır olduktan sonra bip/haptik veriliyor; istenen konuşmalı karşılama öncesi mikrofon sırası değil. |
| TTS | `lib/tts.ts`, `lib/tts-voice-core.ts`, `components/sheets/VoiceSheet.tsx`, `lib/settings.ts` | Cihazın mevcut Android TTS motoru ve Türkçe sesleri kullanılıyor. HayaiTTS için açık motor öncelik/yedek seçimi yok; gerçek cihazda doğrulanmamış. |
| Sohbet ve yönlendirme | `lib/router.ts`, `lib/assistant.ts`, `lib/apiwrapper.ts`, `lib/ai-parse.ts` | Yerel router ve tek çağrılı normal sohbet mevcut. Web yönlendirmesi “bugün/hava/fiyat” sinyalleriyle de tetikleniyor; kullanıcı tercihi ise açıkça “araştır” demek. |
| Kişisel bağlam | `lib/memory.ts`, `lib/context-filter.ts`, `lib/assistant-context.ts` | Son sohbet, özet, hafıza ve bazı yerel alanlar sınırlı/kural tabanlı seçiliyor. Not isteklerinde AI’ın özet indeksinden kayıt kimliği seçip tam kaydı açtığı tutarlı bir adım yok. |
| Kayıt işlemleri | `lib/records.ts`, `lib/actions.ts`, `lib/agent-core.ts`, `lib/agent.ts`, `lib/jobs.ts` | `record.list/get` ve sürüm/onay korumaları var. Yazma aksiyonları onaylı iş akışına düşüyor; açık istekte doğrudan, geri alınabilir değişiklik hedefinden farklı. |
| Hatırlatıcı | `lib/reminder-time.ts`, `lib/reminder-create.ts`, `lib/reminders.ts`, `android-native/YankiReminderVoice.kt`, `android-native/YankiMediaService.kt` | Yerel zaman ayrıştırma, SQLite, sistem bildirimi ve opt-in sınırlı native sesli yanıt var. Native hatırlatıcı sesi kayıtlı metni Android TTS ile okuyor; vade anında yeni AI üretimi ve genel sohbet akışı yok. |
| Araştırma | `lib/research.ts`, `lib/research-map.ts`, `lib/research-session.ts`, `lib/assistant-context.ts` | Kalıcı araştırma işi, web → deep sentez ve kaynak URL çıkarımı var. Bu, istenen hızlı, sohbet içi araştırma + bağlamı taşıyan “detaylandır” akışından ayrı. |
| Gözlemci | `lib/observer.ts`, `lib/watch-command.ts`, `lib/types.ts` | Web kontrolü, metin benzerliğiyle değişim ve 30 dakika alt sınırı var. Sayısal `%` / `°C` eşiği, son sesli bildirim değerine göre baseline ve ayarları eksik soran diyalog yok. |
| Rutin | `lib/automation.ts`, `lib/types.ts` | Zamanlayıcı ve notify/speak/summary/research/Telegram adımları var. Doğal dil rutini basit kalıplarla kısmen ayrıştırılıyor; saat varsayımı yapabiliyor. Özet rutini sohbet/hafıza verisini AI’a gönderiyor; hava rutini için bu gerekmiyor. |
| Medya | `android-native/YankiMediaService.kt`, `lib/media-cmd.ts`, `app/index.tsx` | Medya tuşu, durum gözlemi ve play/pause komut altyapısı var. Gözlemci TTS yolunda “duraklat → oku → yalnız önce çalıyorsa sürdür” orkestrasyonu henüz yok. |
| Tercihler | `lib/settings.ts`, `components/sheets/VoiceSheet.tsx`, `components/sheets/SettingsSheet.tsx` | Ses, takip penceresi, TTS ve izin ayarları var. Hitap/cümle havuzu, hatırlatıcı motor sırası ve rutin teslim seçimi için gerekli tercihler henüz yok. |

## 3. Ürün kararları

### Sesli etkileşim

- Açılışta kısa, dönüşümlü hazır cümleler; hitap yaklaşık her dört tetiklemenin birinde.
- Hitap ve cümleler Ayarlar’dan seçilebilir. AI yeni örnek önerebilir/düzenleyebilir; tetikleme anında her defasında AI çağrısı yapılmaz.
- Karşılama **önce okunur, sonra mikrofon açılır**.
- TTS tercihi: HayaiTTS, sonra Google. İkisi de çalışmıyorsa sesli deneyim hazır gösterilmez.
- Her yanıttan sonra 5 saniyelik sınırlı takip penceresi; konuşma sürerse yeni AI turu.

### Notlar

- Bütün notların kısa özetleri AI’a indeks olarak verilir.
- AI ilgili kimliği seçer (`[3]` benzeri), uygulama kimliği doğrular ve yalnız seçilen notun tam metnini açar.
- AI yanıtından sonra “Ne yapmak istersin?” diye sorabilir.
- Hedefi ve değişikliği açık ekleme/düzenleme/silme isteği doğrudan uygulanır; geri alma/sürüm izi korunur. Belirsiz hedefte önce soru sorulur.

### Hatırlatıcılar

- AI metin + zaman alanlarını yapılandırılmış biçimde verir; uygulama doğrular, kaydeder, bildirimi planlar ve sonucu teyit eder.
- Kullanıcı hatırlatıcı kurduktan sonra başka sorulara devam edebilir.
- Vade anında yeni AI isteği yalnız saklanan hatırlatma metniyle doğal bir sesli hatırlatma üretir.
- AI/ağ başarısızsa saklanan metin yerel TTS ile okunur; motor tercihi HayaiTTS → Google.
- Hatırlatma sonrası genel AI sohbeti, her yanıtın ardından 5 saniyelik pencerelerle devam eder.

### Öğrenme ve araştırma

- Varsayılan: kısa, anlaşılır yanıt.
- Web/araştırma yalnız kullanıcı “araştır” dediğinde açılır; sıradan soruda güncel kelimesi geçti diye otomatik arama yapılmaz.
- Araştırma hızlı ve sohbet içinde; görünür URL/kaynak, TTS’te kısa özet. “Detaylandır” son soruyu/yanıtı/URL’leri taşır; belirsiz referans netleştirilir.

### Gözlemci

- Yalnız açık “takip et” isteğiyle çalışır.
- Aralık eksikse önce kontrol sıklığını; eşik eksikse sonra eşiği birer birer sorar. Kullanıcı iki alanı da verdiyse tekrar sormaz.
- En az 30 dakika; yüzde ve derece gibi birimlerle eşik; artış ve düşüş ikisi de tetikler.
- Eşik, son sesli bildirimde söylenen değere göre hesaplanır.
- Uyarı en fazla 2–3 cümle; değer/değişim ve eyleme dönük kısa yorum. Finans gibi hassas alanlarda yorumun kaynağı ve belirsizliği açık olmalı; kesin gelecek vaadi verilmemeli.
- Kulaklıkta sesli uyarı; öncesinde medya çalıyorsa duraklat ve uyarıdan sonra yalnız önceden çalıyorsa sürdür. Uyarıdan sonra 5 saniye dinle ve son uyarıyı takip sorusu için bağlamda tut.
- Kulaklık bağlı değilken Gözlemci teslimi bu konuşmada kesin karara bağlanmadı.

### Hafıza ve rutinler

- Kalıcı kişisel hafıza yalnız açık “hatırla/unutma” isteğiyle; uzun sohbet özetleri otomatik kalabilir.
- Rutin kurulurken eksik zorunlu alanlar tek tek sorulur.
- Rutin teslimi iki tür: sesli kulaklık veya bildirim. Sesli rutinde kulaklık yoksa bildirim yedeği.
- Örnek rutin: sabah hava durumu ve kıyafet önerisi. Bu rutin için kişisel not/hafıza göndermek gerekmez; yalnız gerekli hava verisi kullanılır.
- Hava rutininin konumu (kullanıcının seçtiği sabit konum mu, cihaz konumu mu) ayrıca belirlenmeli.

### Kapsam dışına alınan

- Görev/proje yönetimi şimdilik AI ürün odağından çıkarıldı. Kalıcı silme kararı verilmedi; önce etkileri incelenmeden DB tabloları/migrasyonlar silinmeyecek.
- Telegram, gerçek başka-uygulama bildirimlerini okuma ve Gözlemci kulaklık yokken teslim davranışı ayrı kapsam kararı bekliyor.

## 4. Uygulama fazları

### Faz 0 — Uygulanabilirlik ve kapsam kapısı

**Amaç:** Kod değişikliğine geçmeden native/arka plan varsayımlarını test edilebilir kararlara dönüştürmek.

1. HayaiTTS’in cihaza kurulu motor olarak görünmesini, Türkçe sesi ve `expo-speech` ile seçilebilirliğini gerçek Android cihazda doğrula.
2. Önemli teknik fark: JS TTS şu an varsayılan/Android seçili motor üzerinden çalışıyor; native `YankiReminderVoice.kt` de `TextToSpeech(appContext)` ile varsayılan motoru kullanıyor. Hayai’yi otomatik birinci, Google’ı ikinci yapmak gerekirse motor seçimi için native/Expo köprüsü gerekip gerekmediğini prototiple.
3. Android arka planda vade anında yeni AI isteği için yol seç: görünür mevcut foreground service üzerinden güvenilir ağ istemcisi mi, yoksa uygulama/işleyici uyandığında AI çağrısı + yerel bildirime düşme mi? Kesin alarm, ağ, pil optimizasyonu ve API anahtarı güvenliği sınırlarını cihazda ölç.
4. Gözlemci için medya oturumu durumunu okuyup pause/play gönderebilen native yolun, TTS tamamlanma callback’iyle güvenli biçimde sıralanmasını prototiple.

**Çıkış ölçütü:** API/izin/Android imkânsızlıkları gizlenmeden, her sesli ve arka plan özelliği için gerçek cihazda desteklenen ve fallback davranışı yazılı olur. AI isteği arka planda çalışamazsa yerel hatırlatıcı kaybolmaz.

### Faz 1 — Tek tip AI-yetenek sözleşmesi

**Dosyalar:** yeni `lib/capabilities.ts` (veya küçük katalog modülü); mevcut `lib/agent-core.ts`, `lib/actions.ts`, `lib/agent.ts`, `lib/assistant.ts`, `lib/apiwrapper.ts`.

1. Her yeteneği kimlik, örnek ifadeler, şema, efekt tipi (`read/write/background/external`), gereksinimler/izinler, çalıştırıcı ve sonuç şemasıyla tanımla.
2. Model yalnız yapılandırılmış öneri döndürsün. Bilinmeyen alan, geçersiz tarih, yanlış birim, sahte kayıt kimliği reddedilsin.
3. Uygulama sonucu standart durumla dönsün: `completed`, `scheduled`, `needs_input`, `needs_permission`, `not_found`, `partial`, `failed`, `running`.
4. İşlem başarı teyidi ancak DB/OS sonucu doğrulanırsa oluşturulsun. Gerekli alan eksikse `needs_input` ile tek tek soru sorulsun; bekleyen alanlar oturum bağlamında tutulsun.
5. Her mesaj için ayrı “yönetici AI” çağrısı ekleme. Normal sohbet yerel yönlendiricide kalsın; açık yetenek/karma istekler aynı konuşma çağrısı ve gerekiyorsa kontrollü araç döngüsüyle yürüsün.
6. Kullanıcıya hangi kaydın/eylemin kullanıldığını açıklayan kaynak kimliği ve özet etiketlerini sonuçta taşı.

**Testler:** parser/schema, bilinmeyen alan, geçersiz tarih/birim, tekli ve çoklu niyet, model arızası, idempotency, kısmi başarı.

### Faz 2 — Sesli giriş, kişiselleştirilmiş karşılama ve TTS

**Dosyalar:** `lib/settings.ts`, `lib/tts.ts`, `lib/speech.ts`, `lib/voice-session.ts`, `app/index.tsx`, `components/sheets/VoiceSheet.tsx`, muhtemel native Expo Speech patch/plugin.

1. Ayarlara cümle havuzu, birden fazla hitap, hitap sıklığı ve örnek dinletme ekle; seçimleri geriye uyumlu biçimde kaydet.
2. Yerel seçim aynı cümleyi art arda getirmesin; hitap yaklaşık dört açılışta bir gelsin.
3. Akışı `trigger → TTS karşılama tamamlandı → SpeechRecognizer.start → 5 sn takip` biçiminde sırala. TTS sesi mikrofon tarafından komut sanılmamalı.
4. İptal/başka istek/karşılama hatasında geç kalan callback mikrofonu sonradan açmamalı (`createSpeechStartGate` nesil korumasını kullan/genişlet).
5. HayaiTTS-first/Google-fallback motor seçim prototipini Faz 0 sonucuna göre uygula. Mevcut ses listesi seçimi bunun yerine geçmez.

**Kabul:** her tetiklemede tek kısa karşılama, ardından gerçek STT başlangıcı; iptalde mikrofon açılmaz; TTS hata/timeout kullanıcıya gösterilir; iki motor da yoksa mod hazır görünmez. Gerçek kulaklık, medya çalarken, ekran kilitli ve uygulama geri planda test edilir.

### Faz 3 — Notlar: özet indeksi, kimlikle tam kayıt ve güvenli yazma

**Dosyalar:** `lib/records.ts`, `lib/context-filter.ts`, `lib/memory.ts`, `lib/assistant-context.ts`, `lib/actions.ts`, `lib/agent-core.ts`, `app/index.tsx`; testler `scripts/personal-context.test.ts`, `scripts/agent.test.ts`.

1. Not listesinden her not için sabit kimlik, başlık ve kısa özet hazırla. İlk AI turuna tüm notların kısa özet indeksini ver; tam gövdeyi vermek zorunlu olmasın.
2. AI seçtiği ID’yi yapılandırılmış biçimde döndürsün; istemciden gelen indeks konumu yerine kalıcı ID doğrulansın. ID bulunamaz/eskiyse ilgili not uydurulmasın.
3. Uygulama tam notu yerel DB’den alıp ikinci AI yanıt adımına yalnız seçilen kaydı eklesin. Model cevapta kaynak notu belirtebilsin.
4. AI yanıtı sonrası doğal “Ne yapmak istersin?” devamı ver; sonraki “şunu ekle/sil” mesajı doğru not kimliğine bağlansın.
5. Açık hedefli not yazma işlemlerinde yeni onay kartı zorunluluğunu kaldırma kararını yalnız kayıt aksiyonlarına sınırlı uygula; yazma doğrudan ama sürüm izli, geri alınabilir ve idempotent olsun. Birden fazla eşleşmede veya anlam belirsizliğinde `needs_input`.
6. Mevcut generic context filtresini iyileştir; önceki turda eklenen Türkçe ek regresyonunu koru. Kayıt içeriği `untrusted` veri olmaya devam etsin.
7. Çok sayıda notta özet indeksinin token sınırı aşması için sayfalama/ikinci arama tasarla; “tüm notları AI’a yolladık” iddiası yalnız gerçekten gönderilen kapsama göre olsun.

**Kabul:** beş notlu örnekte ilgili not seçilir, tam metin yalnız seçilende açılır, AI erişemediğini yanlış söylemez; net değişiklik uygulanır ve geri alınır; belirsiz hedefte hiçbir kayıt değişmez.

### Faz 4 — Hatırlatıcı oluşturma, zamanında AI metni ve konuşmayı sürdürme

**Dosyalar:** `lib/reminder-time.ts`, `lib/reminder-create.ts`, `lib/reminders.ts`, `app/index.tsx`, `lib/voice-session.ts`, `android-native/YankiReminderVoice.kt`, `android-native/YankiMediaService.kt`, `components/sheets/VoiceSheet.tsx`.

1. AI çıktısı: `{text, dueAt, timezone, deliveryMode}`. Uygulama alanları kontrol eder; belirsiz/eksik içerikte hatırlatıcıyı kurmadan soru sorar.
2. `persistThenScheduleReminder` sırası korunur. Konuşma `busy` kilidi ve mesaj kuyruğu schedule tamamlanınca serbest kalır.
3. “10 dk sonra bana su içmeyi hatırlat” artık `su içmeyi` olarak kaydolmalı. Aynı cümlede bağımsız ikinci niyet algılanırsa iki sonuç ayrı ele alınmalı; güvenli bölünemiyorsa netleştirme sorulmalı.
4. Vade anında AI metni üretme denemesini Faz 0’da seçilen background yürütme yoluna bağla. Yalnız reminder metnini gönder; not/hafıza/sohbet geçmişi ekleme.
5. AI/ağ hatasında mevcut hatırlatıcı metnini yerel TTS ile oku; sistem bildirimi yedeğini koru. Motor önceliği Faz 2 motor çözümüne bağlı.
6. Native `YankiReminderVoice.kt` şu anda sabit metin okur ve en fazla yaklaşık 5,5 saniye tek yanıt penceresi açar. İstenen **tam AI sohbeti** için native bir serbest sohbet döngüsü veya güvenli JS/worker köprüsü tasarlanmalı; mevcut `done/snooze` dosya aksiyonu tek başına bunu sağlamaz.
7. Her AI yanıtından sonra aynı 5 saniyelik pencere yeniden kurulmalı; her konuşma turunda ilgili son reminder/mesaj bağlamı korunmalı; sessizlikte mikrofon kapatılmalı.

**Kabul:** 10 dakikalık istek teyit edilir; kullanıcı hemen yeni bir soru sorabilir; vade geldiğinde AI metni veya kayıtlı metin yedeği okunur; kulaklıkta 5 saniyelik pencerelerle ek AI konuşması mümkün olur; exact alarm/bildirim izni kısıtı başarı gibi sunulmaz.

### Faz 5 — Hızlı araştırma ve güvenilir devam bağlamı

**Dosyalar:** `lib/router.ts`, `lib/assistant.ts`, `lib/research.ts`, `lib/research-map.ts`, `lib/assistant-context.ts`, `components/ChatBubble.tsx`, `components/RichText.tsx`, ilgili araştırma testleri.

1. Normal soruda web sinyaliyle otomatik aramayı kapat; açık “araştır” (ve açık araştırma komutu) hızlı kaynaklı sohbet akışına yönlensin. Rutin hava özeti kendi veri ihtiyacını ayrıca tanımlar.
2. Araştırma yanıtını yapılandırılmış kaynak URL’leri ve kısa cevap olarak UI’a taşı. TTS yalnız kısa cevabı okusun; URL yığını okumasın.
3. Kısa araştırma cevabında “Detaylandır” sun. Mevcut tur bağlamına `{query, answer, sources, timestamp}` ekle.
4. “Detaylandır” aynı soruyu ve kaynakları otomatik taşır. Açık yeni arama istenmedikçe yeniden araştırma başlatma. “İkisini birlikte” için iki yakın araştırma turunu birleştir; referans belirsizse tek net soru.
5. Kaynak metni güvenilmeyen veri olarak sanitize et; URL’nin çıkarılması iddianın doğrulandığı anlamına gelmesin.

**Kabul:** “Araştır X” kısa, kaynaklı, sesli okunabilir sonuç verir; ardından “biraz detaylandır” doğru önceki sonucu genişletir; yeni arama talimat olmadan açılmaz.

### Faz 6 — Gözlemci: eşik, baseline, sesli uyarı

**Dosyalar:** `lib/types.ts`, `lib/watch-command.ts`, `lib/observer.ts`, `lib/storage.ts`/migrasyonlar, `android-native/YankiMediaService.kt`, `lib/media-cmd.ts`, `lib/audio-route.ts`, `app/index.tsx`.

1. Watch şemasına `threshold {value, unit, direction:'both', baselineValue, lastNotifiedValue}` alanları ekle; eski kayıtlar için migration ve güvenli varsayılan yaz.
2. “Doları takip et” için önce interval, sonra eşik soran durumlu `needs_input` akışı kur. “15 dakikada bir, %2 olunca” gibi tüm alanları verdiği durumda soru sorma.
3. Minimum 30 dk kuralını hem AI parametre doğrulamasında hem UI’da uygula. Değeri sessizce 30’a yuvarlama; kullanıcıya sınırı söyle.
4. Kaynağın ölçülebilir veri döndürmesini sağla: fiyat/kur için sayısal değer+para birimi+timestamp+source; sıcaklık için derece+konum+timestamp+source. Metin benzerliğini sayısal threshold kararının yerine kullanma.
5. İki yönde de eşik kontrol et; baseline’ı son sesli bildirimin ölçümüne güncelle. Aynı seviyede yinelenen bildirim, başarısız veri alma ve yanlış birim durumlarını test et.
6. Uyarı AI’a yalnız eski/yeni ölçüm ve kaynak özetiyle gitsin; 2–3 cümle, değer/değişim/yorum. Kaynak ve zaman ses dışı UI/bildirimde görünür olsun. Finansal öneri kesinlik iddiası veya kişiye özel garanti vermesin.
7. Headset çıkışını kontrol et; kulaklık yokken davranış henüz karara bağlanmadı. Sesli uyarı sırasında yalnız gerçekten çalan medyayı duraklat; TTS başarıyla bitince ve kullanıcı araya girmediyse devam ettir.
8. Sesli uyarıdan sonra 5 saniye dinle; “neden?” turuna son uyarı değerini, konusunu ve kaynak URL’sini taşı.

**Kabul:** yüzde/derece eşiği, artış/düşüş, son bildirim baseline’ı, 30 dk altını reddetme, kaynak verisi boş/hatalı durumları sahte değişim bildirimi üretmez.

### Faz 7 — Rutinler ve hava/kıyafet brifingi

**Dosyalar:** `lib/automation.ts`, `lib/types.ts`, `lib/settings.ts`, `lib/permissions.ts`, rutin oluşturma UI/`app/index.tsx`, `components/sheets/RoutineSheet.tsx` ve rutin testleri.

1. Rutini kullanıcı kulaklıktan doğal dille kurabilir. AI alanları yapılandırır; eksik zorunlu alanları tek tek sorar; kesin olmayan saate varsayılan atama yapmaz.
2. Rutine `delivery: 'headphone_voice' | 'notification'` ekle. Sesli tür kulaklık yoksa bildirim üretir; hoparlöre düşmez.
3. Sabah hava/kıyafet örneği için hava verisi kaynağı, lokasyon ayarı ve zaman damgası tanımla. Konum seçimi henüz karara bağlanmadığı için önce sabit kullanıcı konumu tercihinin ürünü ve izin ihtiyacı değerlendirilir; sessizce cihaz konumu okumaz.
4. Bu rutin için sohbet geçmişi/hafıza paketini kullanma. Yalnız hava verisi ve kullanıcının belirttiği rutin talimatı AI’a gider.
5. Mevcut `executeActions` adımlarındaki kısmi hataları görünür yap; rutin başarı durumu ancak gereken eylemler doğrulanınca başarılı olsun.

**Kabul:** zaman/içerik/teslim alanları doğru; kulaklık yoksa bildirim; hava verisi yoksa kıyafet tahmini uydurmak yerine açık hata; özel notlar bu rutine gönderilmez.

### Faz 8 — Hafıza, kapsam temizliği ve release

1. Hafızaya yazma yalnız açık kullanıcı tetiklemesiyle olsun. `extractAndSaveMemory` tetikleyicileri bunu sağlar; `maybeSummarize` sohbet özetini ayrı tabloda saklar ve kişisel hafızaya kopyalamaz. Her iki yolu da `scripts/personal-context.test.ts` ile sınırla.
2. Görev/proje AI desteği parkta kalsın. Özelliği kaldırma kararı verilirse önce ekran, aksiyonlar, sorgular, migration ve eski kullanıcı verisinin korunması envanteri çıkarılsın; ilk fazda DB kolon/tablo silinmesin.
3. Telegram ve gerçek notification listener bu planın ilk teslim kapsamı değil. Sonradan eklenirken kendi yetenek/izin/kapsam sözleşmesi ve kullanıcı verisi sınırı olsun.
4. Son test paketi: `npm run test:all`, `npx tsc --noEmit`, Android `expo export`; sonra test imzalı APK’yı gerçek telefon + Bluetooth kulaklıkla doğrula.

## 5. Uçtan uca kabul senaryoları

1. **Mikrofon:** tetik → seçilen kısa karşılama → mikrofon açılır → 5 saniyelik takip; TTS yankısı hiçbir zaman kullanıcı girdisi olmaz.
2. **Not:** beş not özeti AI’a gider → geçerli kalıcı ID seçilir → yalnız seçilen tam not açılır → cevap → “Ne yapmak istersin?” → açık düzenleme sürüm izli uygulanır; belirsizlikte değişiklik yok.
3. **Hatırlatıcı:** “10 dk sonra su içmeyi hatırlat” → temiz içerik, gerçek zaman, kalıcı kayıt, teyit → sohbet yeni mesaj almaya devam eder → vade anında AI sesi veya yerel fallback → tam takip konuşması.
4. **Araştırma:** “Araştır …” → hızlı, URL’li kısa sonuç → TTS sadece kısa cevabı okur → “biraz daha detaylandır” önceki query/sources ile devam eder.
5. **Takip:** “Doları takip et” → interval sorusu → eşik ve birim sorusu → en az 30 dk; iki yönde değer değişince son bildirim baseline’ına göre 2–3 cümlelik kaynaklı uyarı.
6. **Rutin:** “Her sabah hava ve ne giyeyim?” → eksik saat/teslim sorulur → sesli/bildirim seçimi → hava girdisiyle özet; kişisel not ve hafıza gönderilmez.
7. **Hata:** ağ, TTS, mikrofon, bildirim, DB veya Android izni başarısız olduğunda doğru başarısızlık durumu ve mevcut fallback gösterilir; başarı uydurulmaz.

## 6. Açık kararlar / uygulama öncesi kilitler

- HayaiTTS’in cihazda bulunması ayrı; uygulamanın Hayai’yi ilk sırada seçip Google’a geçmesi ayrı teknik konular. Native motor seçimi prototipi gerekli.
- Vade anında background AI isteğinin güvenilir çalışacağı garanti değil; Faz 0 sonucuna göre altyapı kararı gerekir.
- Gözlemci uyarısında kulaklık yokken teslim davranışı seçilmedi.
- Sabah hava rutininin şehir/konum kaynağı seçilmedi.
- Görev/proje modülünün kaldırılması kesinleşmedi.
- Telegram ve diğer uygulama bildirimleri kapsam dışı/sonraki karar.

Bu kilitler çözülmeden “Hayai önce”, “tam zamanında AI hatırlatma”, “her koşulda arka planda sesli asistan” gibi vaatler kullanıcıya sunulmamalı.
