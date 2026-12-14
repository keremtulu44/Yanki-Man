# Yankı — AI entegrasyonu uygulama planı

**Tarih:** 14 Aralık 2026 (başlangıç: 13 Aralık)

**Belge türü:** Kod tabanı incelenerek hazırlanmış uygulama ve kabul planı

**Durum:** Yazılım uygulamaları, yerel kontroller, Android release derlemesi ve Android 34 emülatöründe kurulum/açılış doğrulaması tamamlandı. Gerçek cihaz/Bluetooth kabulü aşağıda ayrı ve açık tutulur; fiziksel doğrulama yapılmadan “her şey cihazda çalışıyor” anlamına gelmez.

> Plan, mevcut dosyaları ve kullanıcıyla netleşen ürün tercihlerini ayırır. Android arka planı, HayaiTTS, alarm teslimi, mikrofon ve medya davranışı fiziksel cihaz testi olmadan “çalışıyor” kabul edilmeyecek.

## Uygulama takibi

Bu tablo kod tabanındaki kanıtlanabilir ilerlemeyi gösterir; “kısmi” satırların kabul ölçütü tamamlanmış sayılmaz. Cihaz gerektiren adımlar yalnız gerçek cihaz denemesiyle kapatılabilir.

| Faz | Durum | Kalan başlıca işler / kanıt |
|---|---|---|
| 0 — Uygulanabilirlik | **Kod uygulandı; fiziksel ölçüm açık** | HayaiTTS/Google native motor seçimi, Android arka plan AI istemcisi ve medya/TTS sıralaması eklendi; gerçek motor, ağ, pil, alarm ve Bluetooth davranışı fiziksel cihazda ölçülmedi. |
| 1 — Yetenek sözleşmesi | **Yazılım tamamlandı** | Kayıt/backlog, hatırlatıcı, kalıcı araştırma, gözlemci ve rutin aynı sözleşmede; strict şema, DB teyidi, istek kimliği, standart durum ve en fazla dört açık bağımsız niyetli cümle için seri yürütme testli. |
| 2 — Ses/karşılama | **Yazılım tamamlandı; cihaz açık** | Yerel dönen cümle/hitap, örnek dinletme, karşılama tamamlanmadan STT açılmaması, iptal/generation, native Hayai → Google önceliği, hata/timeout ve hazır görünmeme kapıları var. |
| 3 — Notlar | **Yazılım tamamlandı** | İlk turda en fazla 40 kısa indeks; doğrudan hedef araması 500 kayıt içinde, sayfalama `limit=5` (1–20), `offset=0…10000`, kalıcı ID doğrulaması ve seçili notun tam gövdesi; sürümlü/idempotent doğrudan yazma, belirsiz hedefte değişiklik yok ve son dört geçmiş turu. |
| 4 — Hatırlatıcılar | **Yazılım tamamlandı; cihaz açık** | Konu/zaman netleştirme; kayıt önce, OS bildirim teyidi; vade anında yalnız kayıtlı metinle AI, hata veya ağ yoksa local fallback; native 5 sn pencerelerle genel takip, snooze/done ve ack dosyası; sistem bildirimi yedeği. Exact alarm, Android arka planı ve mikrofon gerçek cihazda doğrulanacak. |
| 5 — Araştırma | **Yazılım tamamlandı** | Açık “araştır” ve somut canlı hava/kur/fiyat/haber soruları hızlı `web` sohbeti; kişisel not/plan yerel, saat/tarih `local`, “detaylandır” seçili bağlamı taşır ve yeni arama açmaz. URL/atıf/kod TTS’te okunmaz; web başarısızsa offline modele düşmez. 20 senaryoluk mock raporu: `docs/WEB-ARASTIRMA-TEST-RAPORU.md`. |
| 6 — Gözlemci | **Yazılım tamamlandı; cihaz açık** | v7 migration; sayısal `%` / `°C`, 30 dk altını reddetme, iki yönlü eşik, ilk ölçüm baseline, `lastNotifiedValue` ve yalnız tamamlanan TTS sonrası `lastSpokenValue`; kaynak/zaman/birim doğrulaması, UI kaynak, özel çıkış, medya pause/resume ve 5 sn takip koruması. Kaynak doğruluğu bağımsız değil; fiziksel teslim ölçülmedi. |
| 7 — Rutinler | **Yazılım tamamlandı; cihaz açık** | Eksik alanlar tek tek; kulaklıkta ses veya bildirim; özel çıkış doğrulanamazsa bildirim yedeği; sabit şehir ayarı (GPS yok), taze kaynak/zaman/şehir/birim kontrolü; hava rutini kişisel not/hafıza/sohbet göndermez. Kaynak doğruluğu ve cihaz teslimi ayrı doğrulanacak. |
| 8 — Release/kapsam | **Yazılım, APK ve emülatör tamamlandı; fiziksel cihaz açık** | Kalıcı hafıza yalnız açık “hatırla/unutma”; sohbet özeti otomatik kişisel hafızaya kopyalanmaz. Görev/proje DB’si korunur; Telegram/başka uygulamanın bildirimi kapsam dışı. Yerel/CI testleri, TypeScript, Android export, release APK ve Android 34 emülatör kurulum/açılışı geçti; fiziksel cihaz durumu aşağıda ayrı izlenir. |

**14 Aralık yazılım doğrulaması:** `npm run test:all` ve `npx tsc --noEmit` geçti. Android `npx expo prebuild --platform android --clean`, `node scripts/patch-android.js` (43 kontrol) ve `npx expo export --platform android` (1514 modül, 5,44 MB Hermes bundle) geçti. `npm run test:agent` 195/195; not seçimi, sayfalama, eski hedef, sürüm/gövde koruması ve uydurulan ID reddi testli. Bunlar gerçek Android cihaz, Bluetooth ve canlı AI/API doğrulaması değildir.

**Notlar (Faz 3):** `lib/note-context.ts`, `lib/agent-core.ts` ve `app/index.tsx` seçili notu yalnız `record.get` ile doğrulanmış kayıtla saklar. Önceki asistan metni yetkilendirme değildir. İndeks `40` ile sınırlı; kapsam sayısı açıkça söylenir. `record.list` SQL sayfalaması, sorgu/offset ve `hasMore` taşır; son dört sohbet turu kronolojik ve çift tam veri kullanmadan korunur. Açık hedefli ekleme/eski gövdeyi koruma, sürüm ve belirsizlik testleri vardır.

**Native ses/hatırlatıcı (Faz 2 ve 4):** `android-native/YankiTtsEngine.kt` kurulu HayaiTTS/Google motorlarını ayrı seçer; `YankiTtsPackage.kt` React Native’e kaydedilir; Expo Speech yalnız native köprü bulunmayan platformda yedektir. `YankiReminderAi.kt` API anahtarını Android Keystore AES/GCM ile saklar; vade anında yalnız reminder metni gönderilir, sohbet geçmişi/not/hafıza gönderilmez. Başlangıç AI isteği 3 sn bağlantı/3,5 sn okuma sınırıyla yerel fallback’e düşebilir; ağ yoksa metin kaybolmaz. `YankiReminderVoice.kt` 5 sn takip pencerelerini her yanıt sonrası tekrar açar, en fazla sekiz konuşma turu kabul eder. Done/snooze JS ile ayrı ack dosyası üzerinden uzlaştırılır; native snooze ve done, JS yeniden eşitlerken geçerli kalır. İzin reddi, Android arka plan kısıtları ve gerçek kulaklık davranışı ayrı doğrulanacaktır.

**Gözlemci/hava (Faz 6 ve 7):** Ölçüm JSON’unda sayısal değer, birim, zaman ve kaynak URL’si gerekir; geçersiz/boş veri eşik bildirimine dönüşmez. `lastNotifiedValue` aynı sistem bildiriminin yinelenmesini önler, `lastSpokenValue` yalnız tamamlanan TTS sonrası referans olur. Gözlemci için konuşma öncesinde özel çıkış/medya durumu doğrulanır; yalnız gerçekten oynayan medya duraklatılır ve kesilmediyse yeniden oynatılır. Uyarı sonrasında 5 sn takip; “neden?” bağlamı son uyarı ve kaynakla sınırlıdır. Hava rutini Ayarlar’daki sabit şehirle çalışır; GPS izni kullanılmaz. Web JSON şehir, °C, 3 saat içindeki zaman ve güvenli kaynak URL’si doğrulanmadan kıyafet/hava özeti üretilmez. Hava rutininde kişisel bağlam gönderilmez.

**APK izleme:** Dal `arena/acb01985-yanki-man` uzak repoya yayınlandı. İlk GitHub Actions [#49328976961](https://github.com/keremtulu44/Yanki-Man/actions/runs/49328976961), commit `8ea4b66`, TypeScript/test/audit/export ve native patch kapılarını geçti; Gradle Kotlin `YankiReminderAi.config()` expression-body `return` hatasını yakaladı. Hata block-body ile düzeltildi. İkinci çalışma [#49331619699](https://github.com/keremtulu44/Yanki-Man/actions/runs/49331619699), commit `1ffd110`, Maven Central’dan `gson:2.9.1` POM’u alırken geçici ağ hatasıyla durdu; Google’ın Maven Central aynası Gradle buildscript/proje/plugin depolarına eklendi. Sonraki emülatör kurulum adımı da runner’ın hazır SDK’sına taşındı; action’ın çok satırlı `script` girdisini satır satır ayrı `sh -c` olarak çalıştırması nedeniyle test tek Bash dosyasına alındı. Sonuç: commit `5d59bef` için [#49343809632](https://github.com/keremtulu44/Yanki-Man/actions/runs/49343809632) tüm işlerde başarılı. Yerel sandbox’ta JDK, Android SDK ve telefon/ADB yoktur; derleme/emülatör GitHub üzerinde doğrulandı.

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

## 2. Dosya incelemesinden görülen başlangıç temeli (tarihsel; güncel durum yukarıda)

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

- Bütün notlar için kısa özet indeksi hazırlanır. Tek turda en fazla 40 özet gönderilir; daha fazlası varsa kapsam sayısı açıkça söylenir ve hedef arama/SQL sayfalamasıyla devam edilir.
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
- Açık “araştır” ve somut güncel hava/kur/fiyat/haber soruları `web`’e gider; sıradan kavram tanımları, matematik ve kişisel veri istekleri web’e yönlenmez. “Bugün ne yapmalıyım” kişisel plandır; “bugün dolar kaç” canlı veridir.
- Hava sorusunda şehir belirtilmediyse sabit şehir tercihi kullanılır; yoksa tek soru sorulur. “Saat kaç” ve tarih yerel cihaz saatinden üretilir; API çağrılmaz.
- Araştırma hızlı ve sohbet içinde; görünür URL/kaynak, TTS’te kısa özet. “Detaylandır” son soruyu/yanıtı/URL’leri taşır; belirsiz referans netleştirilir. Web hatası offline modele düşmez; kaynak bağlantısı olmayan canlı değer hata sayılır.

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
- Hava rutini yalnız kullanıcının Ayarlar’dan girdiği sabit şehri kullanır; cihaz konumu/GPS otomatik okunmaz. Şehir yoksa açık hata verilir.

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
6. Native `YankiReminderVoice.kt` artık AI metni/yerel yedek, `done/snooze` ve her yanıttan sonra 5 sn genel sohbet penceresiyle çalışır; en fazla sekiz tur sınırı vardır. Native/JS dosya aksiyonları ve gerçek cihazdaki mikrofon/arka plan davranışı ayrı doğrulanır.
7. Her AI yanıtından sonra aynı 5 saniyelik pencere yeniden kurulmalı; her konuşma turunda ilgili son reminder/mesaj bağlamı korunmalı; sessizlikte mikrofon kapatılmalı.

**Kabul:** 10 dakikalık istek teyit edilir; kullanıcı hemen yeni bir soru sorabilir; vade geldiğinde AI metni veya kayıtlı metin yedeği okunur; kulaklıkta 5 saniyelik pencerelerle ek AI konuşması mümkün olur; exact alarm/bildirim izni kısıtı başarı gibi sunulmaz.

### Faz 5 — Hızlı araştırma ve güvenilir devam bağlamı

**Dosyalar:** `lib/router.ts`, `lib/assistant.ts`, `lib/research.ts`, `lib/research-map.ts`, `lib/assistant-context.ts`, `components/ChatBubble.tsx`, `components/RichText.tsx`, ilgili araştırma testleri.

1. Açık “araştır” (Türkçe ek/ASCII varyantları dahil) ve somut güncel hava/kur/fiyat/haber sorularını hızlı, kaynaklı `web` sohbetine yönlendir. Kavram, matematik ve kişisel veri ayrı kalır. Rutin hava özeti kendi veri ihtiyacını ayrıca tanımlar.
2. Araştırma yanıtını yapılandırılmış kaynak URL’leri ve kısa cevap olarak UI’a taşı. Web tek JSON yanıtı kullanır; URL, atıf, kaynak listesi, tablo ve kod TTS’te okunmaz. Web hatası offline modele düşmez.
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

- HayaiTTS’in fiziksel cihazda kurulması ve Türkçe sesinin çalışması ayrı; native kod Hayai’yi ilk sırada seçip Google’a geçer, ancak gerçek motor/cihaz doğrulaması açık.
- Vade anında background AI yolunun gerçek Android ağ/Doze/pil koşullarında güvenilir çalışması ölçülmedi; yerel hatırlatma ve sistem bildirimi yedeği korunur.
- Gözlemci kulaklık yokken otomatik ses kullanmaz; mevcut sistem bildirimi korunur. Bu davranışın ürün kararı/cihaz testi ayrıca doğrulanacak.
- Sabah hava rutini sabit kullanıcı şehriyle çalışır; canlı hava kaynağının şehir/zaman/URL doğruluğu ve gerçek cihaz teslimi ayrı doğrulanacak.
- Görev/proje modülünün kaldırılması kesinleşmedi.
- Telegram ve diğer uygulama bildirimleri kapsam dışı/sonraki karar.

Bu kilitler çözülmeden “Hayai önce”, “tam zamanında AI hatırlatma”, “her koşulda arka planda sesli asistan” gibi vaatler kullanıcıya sunulmamalı.


## 7. APK ve fiziksel kabul kayıtları

- **Yerel derleme sınırı:** `cd android && ./gradlew :app:assembleRelease --no-daemon` JDK olmadığı için başlatılamadı (`JAVA_HOME is not set and no 'java' command could be found`). Android SDK, `adb` ve fiziksel telefon da sandbox’ta yok. Bu nedenle APK GitHub Actions üzerinde üretilir; eski dalın APK’sı kullanılmaz.
- **CI doğrulama kapısı:** `npm audit --audit-level=high`, TypeScript, tüm regresyon testleri, Android export, clean Android prebuild, native patch, Gradle release, paket/sürüm (`com.yanki.app` / `1.3.0` / `7`), `apksigner verify --print-certs`, izin/font/simge ve SHA-256.
- **Güncel artefakt (doğrulandı):** [Yankı v1.3.0 test APK — `5d59bef`](https://github.com/keremtulu44/Yanki-Man/releases/download/test-arena-acb01985-yanki-man/yanki-test.apk), 86.197.873 bayt. [GitHub Actions #49343809632](https://github.com/keremtulu44/Yanki-Man/actions/runs/49343809632) `success`: audit, TypeScript, tüm regresyon testleri, Android bundle, Gradle release, paket/sürüm, `apksigner verify --print-certs`, izin/font/simge, artefakt, release ve emülatör işlerinin tamamı başarılı. SHA-256: `201c07911b26c2ccb9920292c60c7a385fd8423950d8a617300ce59d35acf67c`; aynı değer [GitHub release](https://github.com/keremtulu44/Yanki-Man/releases/tag/test-arena-acb01985-yanki-man) gövdesi ve asset `digest` alanında görüldü. [APK artefaktı `16789735003`](https://github.com/keremtulu44/Yanki-Man/actions/runs/49343809632/artifacts/16789735003). Sandbox’tan ikili indirme, GitHub’ın `release-assets.githubusercontent.com` yönlendirmesinde ortamın ağ sınırı nedeniyle `EOF` döndürdü; APK GitHub’da yayınlı, CI içinde doğrulanmış ve aynı artefakt emülatöre kurulmuştur. Bu test APK’sı Play Store için değildir.
- **Emülatör (başarılı):** Android 34 Google APIs `x86_64`, Pixel 6. İş `151865093017` (2 dk 21 sn): APK kuruldu, `com.yanki.app/.MainActivity` başlatıldı, süreç PID’si ve aktivite doğrulandı; paket sürümü sorgulandı ve uygulama logcat’inde `FATAL EXCEPTION` / `SIGSEGV` / `fatal error` eşleşmesi olmadı. [Emülatör kanıtı `16789785377`](https://github.com/keremtulu44/Yanki-Man/actions/runs/49343809632/artifacts/16789785377) 5.128 bayt sıkıştırılmış; `emulator-smoke.txt` ve `emulator-app-logcat.txt`. Önceki `android-actions/setup-android@v3` kurulumu, POSIX `pipefail` ve action’ın çok satırlı script davranışı hataları düzeltildi. Bu iş fiziksel Bluetooth veya gerçek mikrofon doğrulaması değildir.
- **Fiziksel kabul (henüz yapılmadı):** Gerçek telefon ve Bluetooth kulaklık ile (1) Hayai → Google ve iki motor da yokken hazır görünmeme, (2) karşılama → STT → 5 sn takip ve iptal, (3) ekran kilitli/arka planda hatırlatma AI/yedek, (4) hatırlatıcı sonrası genel sohbet ve snooze, (5) Gözlemci özel çıkış/medya pause-resume ve “neden?”, (6) rutin ses/bildirim yedeği ve sabit şehirli hava, (7) izinler/Doze/pil ve uygulama yeniden başlatma. Sonuçlar cihaz modeli, Android sürümü, kulaklık, motor sürümü ve log/ekran kaydıyla ayrı kaydedilmelidir.
