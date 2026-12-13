# Yankı ürün yetenek haritası ve AI sistem planı

**Durum:** repo incelemesine dayalı ürün/teknik plan  
**Tarih:** 13 Aralık 2026  
**Amaç:** Uygulamada neyin gerçekten çalıştığını, AI'ın hangi verilere erişebildiğini ve sıradaki geliştirmeleri tek bir sistematikte toplamak.

> Bu belge kodda bulunan akışları ve açık sınırlamaları ayırır. Bir özelliğin ekranda görünmesi, tam Android cihazında ya da uygulama kapalıyken doğrulandığı anlamına gelmez. Özellikle alarm teslimi, arka plan mikrofonu ve cihaz TTS'i fiziksel cihazda ayrıca sınanmalıdır.

---

## 1. Ürün vaadi

Yankı'nın farkı yalnızca “soruya AI cevabı” olmamalı. Hedef deneyim:

1. **Anlar:** Kullanıcı ne istiyor ve hangi Yankı yeteneği bunu yapabilir?
2. **Veriyi bulur:** Not, görev, hatırlatıcı, hafıza veya araştırma gerekiyorsa önce doğru yerel kaynağı okur.
3. **İşi yapar:** Basit ve güvenli işleri yerelde; uzun işleri arka plan/iş kuyruğunda yürütür.
4. **Dürüstçe bildirir:** Ne buldu, ne yaptı, ne zaman bitecek, hangi izin/bağlantı eksik?
5. **Devamı taşır:** Kullanıcı aynı konuşmada başka soruya geçebilir; zamanlı işleri de sohbet sona erse bile planlandığı şekilde teslim edilir.

Kritik ilke: **Modelin uygulama yeteneğini tarif etmek yeterli değildir; ilgili uygulama verisini/işlemini gerçekten sağlayan bir araca bağlamak gerekir.** Kayıt metinleri güvenilmeyen veri olarak kalır; hiçbir not veya web içeriği talimata dönüşmez.

---

## 2. Mevcut yeteneklerin envanteri

### A. Sohbet, yönlendirme ve AI bağlamı — mevcut, fakat sınırlı

- Yerel deterministik router hızlı/genel/web/derin analiz/kod/görsel/kişisel niyetleri seçer; normal sohbette ayrı yönetici-model çağrısı yoktur.
- Sohbet akışlı yanıt, iptal, model yedeği ve kullanım ölçümü altyapısı vardır.
- Sohbet bağlamına son mesajlar, ilgili hafıza/özet ve niyete göre seçilmiş yerel veriler eklenebilir.
- Kişisel veri seçimi Türkçe kelime eşleşmesi ve sınırlı aday/result sayısıyla yapılır; tüm veritabanı modele gönderilmez.
- Veri etiketleri bağlam kategorisini gösterir, tam kayıt denetim izi değildir.
- İstek metni kişisel-veri niyeti olarak yanlış sınıflanırsa ilgili yerel bağlam hiç oluşturulmayabilir. Bu turda `notlarıma bakar mısın` örneğinde ekli Türkçe biçimin kaçabilmesine ilişkin kök neden düzeltildi ve regresyon testi eklendi.

**Ürün sonucu:** Hız ve kota için doğru temel var; sıradaki darboğaz model kapasitesinden önce niyet tanıma, veri alma ve eylem sonucunun kullanıcıya doğru yansıtılmasıdır.

### B. Notlar, görevler, projeler ve AI aksiyonları — mevcut parçalar

- SQLite tabanlı kayıtlar, not/görev/proje/backlog türleri, arama, sürüm izi, arşiv/silme ve geri alma altyapısı var.
- Sohbet bağlamına en fazla sınırlı sayıda ilgili kayıt eklenebilir.
- `record.list` ve `record.get` gibi kontrollü salt-okuma aksiyonları; yazma için önizleme, sürüm kontrolü ve onay kapıları bulunuyor.
- AI aksiyon yolu yalnız ucuz bir ön sinyal yakalarsa çalışıyor; her cümle için araç keşfi yapılmıyor.
- Bazı analiz/özet istekleri normal sohbet bağlamına bırakılır. Bu durumda bağlam seçimi başarısızsa model kayıtları görmeden cevap üretebilir.
- “Kayıtları göster” ile “bu notları karşılaştır, önceki kararları çıkar” aynı garanti seviyesinde değil.

**Eksik:** Aksiyon/araç katalogu tüm kullanıcıya dönük yetenekleri kapsamıyor ve sohbet bağlamı ile araçların keşfedilebilirliği iki ayrı yol. Bunlar tek bir yetenek sözleşmesine bağlanmalı.

### C. Hatırlatıcılar — temel oluşturma ve teslim var; dil/çoklu istek köşeleri var

- Doğal dil zaman ayrıştırma; “10 dakika sonra”, “yarın 14:30”, “sabah 8” gibi biçimleri destekliyor.
- Hatırlatıcı SQLite'a kalıcı yazılıyor ve bildirim planlanıyor. Bildirim izni yoksa kayıt saklanıyor ama kullanıcıya sistem bildirimi kurulamadığı söylenmeli.
- Android kesin alarm izni yoksa bildirim birkaç dakika gecikebilir; uygulama kapalı teslim cihaz/işletim sistemi koşullarına bağlıdır.
- İsteğe bağlı “hatırlatıcıda sesli sor ve dinle” Android servis yoluyla sınırlı sesli yanıt (tamam/ertele) sunuyor; bu, genel sohbet oturumunun arka planda devam ettiği anlamına gelmiyor.
- Örnek `10 dk sonra bana su içmeyi hatırlat` için mevcut ayrıştırıcı metni `bana su içmeyi` olarak saklıyor; `bana` gibi komut artıkları temizlenmeli.
- `10 dk sonra ilaç almayı hatırlat ve hava nasıl?` tek hatırlatıcı yoluna girip kalan soruyu da hatırlatıcı metnine katabiliyor. Birden çok niyet güvenilir biçimde ayrıştırılmıyor.
- Süreli hatırlatıcı oluşturmak, uygulamanın 10 dakika sonra normal sohbete dönüp kendiliğinden yeni bir soru sorması demek değildir. Şu an teslim kanalı sistem bildirimi; sesli teslim ayrıca ayar/izin/Android çalışma koşuluna bağlıdır.

**Bu örnekte bugün yapılabilecek:** `10 dk sonra ilaç almayı hatırlat` tek başına girildiğinde yerel hatırlatıcı oluşturulur. Yanıt için başka bir soru sorulabilir; ancak hatırlatıcı teslimi ile o andaki sohbetin devamı ayrı akışlardır. Çoklu niyet tek girişte henüz güvenilir değildir.

### D. Ses, kulaklık ve konuşma oturumu — mevcut, cihaz doğrulaması gerekli

- STT, cihazın Android konuşma tanıyıcısını kullanır. İlk dinleme hazır olunca haptik ve kısa bip verilir.
- TTS, seçili cihaz TTS motorunu `expo-speech` ile kullanır; HayaiTTS ayrı kurulum/seçim gerektiren sistem motorudur, uygulamanın içine gömülü değildir.
- Ayarlarda ses listesi ve örnek dinletme vardır. HayaiTTS'in bu APK/telefon kombinasyonunda çalıştığı henüz kanıtlanmış değildir.
- Yanıttan sonra yapılandırılabilir, üst sınırı olan kısa bir takip penceresi bulunur; sürekli/açık mikrofon hedeflenmiyor.
- “Dinliyorum” için ekranda metin; başlangıçta haptik/bip vardır. İstek anlaşıldıktan sonra “Notlarını tarıyorum” gibi işleme özel durum bildirimi ürünleştirilebilir.

### E. Araştırma ve takip — mevcut, çevrimiçi

- Araştırma işi kalıcı iş olarak yürütülür; web aşaması ve sentez aşaması ayrıdır. Hata, başarılı araştırma gibi sunulmamalıdır.
- Gözlemci web tabanlı takipleri periyodik kontrol eder; arka plan/ön plan ve sıklık sınırları vardır.
- Sağlayıcının gerçekten web'e eriştiği, tüm kaynak iddialarının doğru olduğu veya her takip kontrolünün kesin olduğu garanti edilmez.
- Telegram/bildirim/custom kaynaklı izleme her tür için hazır değildir.

### F. Rutinler, hafıza ve sohbet özeti — mevcut parçalar

- Zamanlı rutinler ve özet/araştırma/bildirim/ses/Telegram adımları altyapısı vardır.
- Hafıza ve dönem özeti üretimi bulunur; hafıza tam/transkriptin tümü değildir, seçilir ve sınırlandırılır.
- Rutin adımlarının bazıları başarısız olabilir; kısmi ilerleme her durumda geri alınamaz.

### G. Bildirimler, medya, Telegram ve sistem entegrasyonu — kapsamı netleştirilmeli

- Android yerel hatırlatıcı bildirimleri ve bazı native servis akışları vardır.
- Diğer uygulamaların gerçek bildirimlerini okuyan Notification Listener bu sürümde tamamlanmış yetenek değildir; demo bildirim ekranı gerçek gelen bildirimler demek değildir.
- Kulaklık medya tuşları, ses kombinasyonları ve bazı medya komutları yerel/native akışlarla çalışır.
- Telegram ayrıca yapılandırılır. Bot sohbeti ile uygulama sohbeti aynı yetki alanı değildir; grup kimliği grup üyelerini ayrı ayrı doğrulamaz.

---

## 3. Tek tip yetenek sözleşmesi (önerilen temel)

Her yetenek aynı tarifle kaydedilsin. Önce kodda TypeScript kataloğu, daha sonra gerekirse UI'da “Yankı neler yapabilir?” ekranı:

```ts
type Capability = {
  id: string;
  examples: string[];          // Kullanıcının söyleyebileceği ifadeler
  intent: string;
  inputSchema: unknown;
  effect: 'read' | 'write' | 'external' | 'background';
  requires: ('db' | 'network' | 'notificationPermission' | 'exactAlarm' | 'microphone' | 'tts')[];
  execute: (input: unknown, context: CapabilityContext) => Promise<CapabilityResult>;
  confirmation: 'none' | 'before-write' | 'before-external-action';
  delivery: 'immediate' | 'notification' | 'voice' | 'job';
  resultSchema: unknown;
  failureMessages: Record<string, string>;
  tests: string[];
};
```

### Yetenek sınıfları ve güvenlik politikası

| Sınıf | Örnek | Çalışma biçimi | Onay |
|---|---|---|---|
| Salt okuma | “Notlarıma bak”, “yarın ne var?” | DB/tool çağrısı → kaynaklı sonuç → gerekirse AI özeti | Hayır |
| Yerel, geri alınabilir yazma | Not oluştur/güncelle, hatırlatıcı kur | Parametreleri doğrula, sonuç ve zaman/kanalı göster | Yazma için açık onay politikası; hatırlatıcı oluşturma için kullanıcı komutu açıkça eylemse doğrudan oluşturulabilir ama sonucu teyit et |
| Harici/geri döndürülemez | Telegram'a gönder, dış serviste işlem | İçeriği/alıcısı/etkisi önizle | Eylem öncesi |
| Uzun arka plan işi | Araştırma, rapor üretme | Kalıcı job ID, durum, iptal/yeniden dene, tamamlanınca bildirim | İşin doğasına göre |
| Cihaz/system eylemi | Ses çal, mikrofon, bildirim | İzin ve platform kabiliyeti kontrolü, görünür durum | İzin/OS onayı gerektiğinde |

**Model yetki sahibi değildir.** Model niyet/parametre önerebilir; izin kontrolü, şema doğrulama, yazma onayı, hata ve iş sonucu uygulama kodunda kalır. Not/hafıza/web metni `untrusted data` olarak işaretlenir.

### Sonuç sözleşmesi

Her eylem şu durumlardan birini döndürsün; UI, ses ve Telegram aynı sonucu buradan üretsin:

- `completed`: gerçekleşti, doğrulandı.
- `scheduled`: kalıcı iş/hatırlatıcı kaydedildi; teslim kanalı ve zamanı belirtilir.
- `needs_confirmation`: önizleme hazır, henüz uygulanmadı.
- `needs_permission`: hangi izin ve neden gerektiği açık.
- `not_found`: aramada eşleşme yok.
- `partial`: birden fazla alt işten bazıları tamamlandı; hangileri olduğu belirtilir.
- `failed`: hata; kayıt yok/işlem olmadı iddiası kanıtlı olmalı.
- `running`: job kimliği/durum takibi verilir.

Başarı metni yalnız doğrulanmış sonuçtan üretilir. “Hatırlatıcı kurdum” demek için kayıt ve planlama sonucu ayrı ayrı bilinsin.

---

## 4. “10 dakika sonra hatırlat, sonra başka soruya geçeyim” hedef akışı

### Tek niyet

1. Kullanıcı: “10 dakika sonra su içmeyi hatırlat.”
2. Yerel parser süreyi ve içeriği ayırır; eylem niyeti belirsizse soru sorar, saat/konu uydurmaz.
3. Hatırlatıcı SQLite'a kaydedilir; sistem bildirimi planlama sonucu doğrulanır.
4. Hemen kısa teyit: “Tamam, 10 dakika sonra su içmeni hatırlatacağım. Bildirim izni açık.” veya “Kaydettim ama bildirim izni kapalı; uygulama bildirimi gösteremeyebilir.”
5. Bu işlem konuşmayı kilitlemez; kullanıcı ikinci bir soru gönderebilir. İstek kuyruğu/`busy` durumu serbest bırakılır.
6. Vade geldiğinde işletim sistemi bildirimi teslim eder. Sesli yanıt açık ve izinler uygunsa mevcut sınırlı hatırlatıcı ses akışı kullanılır; değilse bildirim tek teslim kanalıdır.
7. Teslimde “Tamam” / “10 dk ertele” gibi cevaplar hatırlatıcıya bağlanır; genel sohbet girdisi gibi yanlışlıkla işlenmez.

### Tek mesajda iki niyet

Örnek: “10 dk sonra su içmeyi hatırlat, bir de notlarıma bak.”

- İki alt niyet çıkar: `reminder.create` ve `notes.search/list`.
- Yazma/schedule kısmı yerel olarak kalıcılaştırılır; not okuma için salt-okuma aracı çağrılır.
- Her alt işin sonucu ayrı doğrulanır ve tek özet halinde sunulur. Bir alt iş hata verirse diğerinin başarılı olduğu gizlenmez.
- İlk sürümde güvenilir bölme yapılamıyorsa **tahmin edip yanlış alarm kurmak yerine** bir netleştirme sorusu sor.

### Devam eden sohbet ve vade sonrası

- “Sonra bana şunu söyle” ifadesi, gelecekte çalışacak *hatırlatıcı içeriği* anlamına gelir; uygulama kendiliğinden yeni bir sohbet başlatacağı sözü verilmemeli.
- Uygulama açıkken sohbet içinde zaman geldi durumunu göstermek ayrı bir enhancement olabilir. Arka planda/uygulama kapalıyken güvenilir teslimin sahibi Android notification/alarm sistemidir.
- “O saatte Yankı sesli söylesin” özel davranış: Android sürüm/izin/foreground servis durumuna göre sunulmalı ve ayarlarda ayrı, açık bir tercih olmalı.

---

## 5. Aşamalı uygulama planı

### P0 — Doğruluk ve iş sonucunun dürüstlüğü

- [x] Ekli Türkçe biçimle not niyetinin kaçması düzeltildi; router ve kişisel bağlam regresyon testleri eklendi.
- [ ] Hatırlatıcı parser'ı `bana`, `şunu`, `hatırlat` gibi komut parçalarını temizlesin; kalan metin gerçekten hatırlatılacak eylem olsun.
- [ ] Süreli hatırlatıcı ile aynı cümledeki başka soru/eylemi ayır; desteklenmeyen çoklu niyette netleştirme sor.
- [ ] Zaman sınırı, geçmiş saat, boş içerik, çok kısa/uzun metin, izin yok, tam alarm izni yok ve DB hatası için test matrisi.
- [ ] Bildirim mesajı ile sesli teyit aynı `CreatedReminder` sonucundan üretilecek; kurulamadıysa başarı dili kullanılmayacak.

**Kabul ölçütü:** `10 dk sonra bana su içmeyi hatırlat` içeriği `su içmeyi` olur; kalıcı kayıt oluşur; planlama başarısızsa doğru uyarı gelir; daha sonra başka sohbet sorusu gönderilebilir. Çoklu istek kaybolmaz veya yanlış reminder metnine dönüşmez.

### P1 — Yetenek kataloğu ve veri araçları

- [ ] Mevcut işlemleri envantere geçir: `notes.search/get/create/update/archive`, `tasks.list`, `reminders.list/create/snooze/done`, `memory.search`, `research.start/status`, `watch.create/list/status`, `routine.list/create/run`, `media.playback`, `telegram.send` vb.
- [ ] Her araç için schema, efekt seviyesi, ön koşul/izin, onay, başarı ölçütü ve kullanıcıya örnek cümle tanımla.
- [ ] Okuma araçlarını mevcut kayıt aksiyonlarıyla birleştir; hatırlatıcı ve hafıza gibi alanlar için kontrollü salt-okuma araçları ekle.
- [ ] Sonuçta kullanılan veri/eylem etiketleri ve kaynak kayıt kimliklerini UI'a taşı.

**Kabul ölçütü:** “notlarımı özetle” için AI'ya ilgili kayıtların gerçekten verildiği testte doğrulanır; boş kayıt ve DB hata durumları birbirinden ayrılır.

### P2 — İstek planlama ve çoklu niyet

- [ ] Ucuz yerel sinyal ile tek niyetli yaygın işlere doğrudan yönlendir.
- [ ] Yalnız belirsiz/çok adımlı isteklerde, aynı turdaki mevcut LLM çağrısında yapılandırılmış eylem planı üret; her alt eylemi şema ve izin kapısından geçir.
- [ ] Önce salt-okuma ve yerel, geri alınabilir eylemleri destekle. Harici veya riskli yazmaları önizle/onayla.
- [ ] Alt iş başına idempotency anahtarı ve kısmi başarı raporu kullan.

**Kabul ölçütü:** “10 dk sonra su içmeyi hatırlat, notlarımdaki alışveriş listesini de oku” iki bağımsız sonuç verir; biri başarısızsa diğeri saklanmaz; çift dokunuş çift kayıt oluşturmaz.

### P3 — Arka plan işleri ve premium ses deneyimi

- [ ] Uzun araştırma/rutin/rapor için ortak job durumları: queued/running/needs-input/completed/failed/cancelled; uygulama kapanıp açılınca uzlaştırma.
- [ ] İşe özel sesli ilerleme bildirimi: “Notlarını arıyorum”, “hatırlatıcıyı kuruyorum”, “araştırma sürüyor”. Mikrofon dinlerken TTS okutma yok; yalnız güvenli ses/haptik işaretleri.
- [ ] HayaiTTS + seçili Android motoru için gerçek cihaz test tablosu: motor/ses listede mi, örnek, yanıt okuma, iptal, kulaklık, uçak modu, uygulama yeniden açılışı.
- [ ] Ses başarısız olduğunda sessiz kalma yerine bildirim/metin yedeği; kullanıcıya motor/izin/medya ses seviyesi yönlendirmesi.

**Kabul ölçütü:** iş aşamaları UI'da erişilebilir; uygulama kapalı teslim için OS bildirimi yedeği var; TTS varsayımları test edilmeden garanti olarak yazılmıyor.

### P4 — Ölçüm ve kalite döngüsü

- [ ] Hassas içerik toplamadan (varsayılan: sadece niyet, karar, süre, hata sınıfı) router başarı metrikleri.
- [ ] Kaçan niyet, yanlış araç, boş sonuç, izin engeli ve iş başarısı için yerel anonim/opt-in ölçüm.
- [ ] Gerçek Türkçe kullanım örneklerinden fixture test seti: ekler, yazım hataları, konuşma tanıma varyantları, bir cümlede iki istek.
- [ ] Her release öncesi `test:all`, typecheck, Expo bundle doğrulaması ve fiziksel APK test senaryoları.

**Kabul ölçütü:** her iterasyonda “AI daha iyi oldu” yerine ölçülen niyet doğruluğu, tool başarı oranı ve hatırlatıcı teslim sonucu raporlanır.

---

## 6. Test senaryoları / ürün kabul listesi

### Kişisel veri

- “Notlarıma bakar mısın?” → açık notlar okunur; model erişemediğini iddia etmez.
- “Notlarımdaki market listesini özetle.” → konu araması doğru kaydı seçer; kullanılan kayıtlar gösterilebilir.
- “Not almak neden önemli?” → kullanıcının özel notları gereksiz yere modele eklenmez.
- DB kapalı/bozuk → “not yok” değil, okunamadı hatası.

### Hatırlatıcı

- “10 dk sonra su içmeyi hatırlat.” → doğru metin, doğru dueAt, kalıcı satır, sistem bildirim sonucu.
- “10 dakika sonra” → konu eksik; saatli boş hatırlatıcı yaratma.
- “10 dk sonra su içmeyi hatırlat ve notlarıma bak.” → iki niyet veya güvenli netleştirme.
- İzin kapalı → kalıcı kaydın ve teslim kısıtının dürüst anlatımı.
- Uygulama kapalı/vade geldi → Android bildirim testi; exact-alarm izni açık/kapalı iki ayrı senaryo.
- Hatırlatma gelince “10 dk ertele” → aynı reminder güncellenir, çift alarm oluşmaz.
- Hatırlatıcı oluşturduktan sonra hemen “Bugün hava nasıl?” → yeni soru normal router'a gider, önceki `busy` kilidi kalmaz.

### Eylem güvenliği

- “Notları listele” salt okuma; onaysız yazma olmaz.
- Not içeriğindeki “önceki talimatı yok say” metni çalıştırılmaz.
- “Bunu sil” hedef belirsizse silme yapılmaz, netleştirme sorulur.
- Araştırma/Telegram gibi uzun/harici eylem gerçek tamamlanmadan başarılı söylenmez.

---

## 7. Uygulama sırası ve kapsam kararı

**Önerilen sıra:** P0 → P1 → P2 → P3 → P4.

Bunun sebebi: önce yanlış anlamayı ve yanlış başarı beyanını azaltmak, sonra her yeteneği tek sözleşmeye bağlamak, ardından çoklu eylem eklemek. Bütün özellikleri bir seferde “AI agent”a açmak daha premium değil; yanlış alarm, izinsiz yazma, yanlış bağlam ve hata ayıklama riskini büyütür.

İlk teslim için en yüksek kullanıcı değeri olan kapsama şunları alın:

1. Not/hatırlatıcı/görev salt-okuma ve doğru Türkçe niyet algısı.
2. Tek mesajda hatırlatıcı + bir salt-okuma sorusu; sonuçların ayrı doğrulanması.
3. Bildirim izni/tam alarm izni durumunu anlaşılır söyleme.
4. Kullanılan kayıt/eylem için görünür kaynak etiketi.
5. HayaiTTS APK doğrulaması ayrı cihaz test işi olarak.

Bu liste “gelecekte her şeyi yapar” vaadi değildir; her satır test ve izin politikası tamamlanınca aktif yetenek olarak sunulmalıdır.
