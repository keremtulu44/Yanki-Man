# Türkçe ses motoru: araştırma ve entegrasyon sınırları

Değerlendirme tarihi: 13 Aralık 2026. Hedef: tek Android APK, ücretsiz yerel Türkçe seslendirme, iptal edilebilir oynatma ve gerekirse mevcut Google/Android motoruna yedek. Uygulama şu an **yerleşik bir nöral modeli içermiyor**; seçili sistem motorunu kullanıyor. Ses motorunun yerel olduğunu bildirmesi çevrimdışı çalışmanın mutlak kanıtı değildir.

## Adaylar

| Aday | Türkçe / Android | Lisans ve pratik durum |
| --- | --- | --- |
| [HayaiTTS](https://github.com/HayaiApp/HayaiTTS) | Sistem TTS motoru; Türkçe model seçimi ve kurulumu gerekir | Ayrı APK; proje GPL-3.0, model lisansları ayrı. Ayrı uygulama gerektirdiği için tek APK hedefini karşılamaz. |
| [Pocket TTS Turkish](https://huggingface.co/wite-tech/pocket-tts-turkish) + [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) | Altı Türkçe yapay ses; sherpa Android'i destekler | Model kartı CC BY 4.0 ve veri kaynakları/atıf bilgisi içeriyor; dönüştürülmüş ağırlıklar ve tüm bağımlılıklar ayrıca doğrulanmalı. Metin normalizasyonu ve gerçek telefon performansı henüz doğrulanmadı. |
| [Fahrettin Piper](https://github.com/hucremcom/voice-studio-ai/blob/main/VOICES_LICENSES.md) | Topluluk projesinde Türkçe Android dağıtımı raporlanıyor | Kaynağın denetiminde veri CC0 olarak tanımlanıyor, ancak modelin kendi kartı doğrulanmalı. Eski sherpa yapılarıyla eSpeak NG GPL-3; uygulama dağıtımı açısından uyumluluk incelemesi şart. `dfki` sesi aynı denetimde ticari olmayan olarak işaretli. |
| [Okur](https://github.com/ahmethakanbesel/okur-tts) | Türkçe model; ONNX ve taşınabilir frontend | Kod/model ve veri lisansları ve bildirimleri ayrı incelenmeli; RN/Android köprüsü, modelin paketlenmesi ve cihaz performansı burada doğrulanmadı. |

Pocket modelinin [sherpa için INT8 topluluk dönüştürmesi](https://github.com/halidduman/kitapcik-tts-models/releases/tag/pocket-tts-tr-v1) GitHub sürüm metadata'sında **91.600.849 bayt** sıkıştırılmış ve SHA-256 `04217df31ee2a28d33ec251e6292356cfa2f39d2dbb924c0325ec785a23630f8` olarak belirtiliyor. Model dosyası bu ortamda GitHub'ın release-assets sunucusuna yönlendirildiğinde indirilemedi; hash'i, arşiv içeriği ve ses üretimi bağımsız doğrulanmadı. [sherpa 2.0.3 sürümündeki](https://github.com/k2-fsa/sherpa-onnx/releases/tag/v2.0.3) standart Android AAR metadata'sı 52.411.426 bayt; mimari filtreleme ve sıkıştırma sonrası gerçek APK boyutu ölçülmedi. Bu sayıları birleştirip kesin APK boyutu olarak sunmayın.

Model kartı CC BY 4.0 ve eğitim metinlerinde farklı lisanslar belirtiyor. Model, tokenizer, ses embedding'i, ONNX runtime ve olası frontend sürümlerinin her biri için lisans/atıf kontrolü yapılmalı; ses klonlama kullanıcı izni olmadan uygulanmamalı. Eski sherpa sürümlerinde eSpeak NG'nin dahil edilmesi GPL sonuçları doğurabilir; [2.x değişikliklerine ilişkin tartışma](https://github.com/k2-fsa/sherpa-onnx/issues/4257) belirli AAR'ın eksiksiz lisans denetimi veya hukuki görüş değildir.

## Uygulanabilir sonraki aşama

1. Sabit sürümlü AAR ve model dosyalarını yetkili kaynaktan edinip SHA-256 doğrula; model ve tüm seslerin atıflarını APK'da dağıt. Büyük ağırlıkları normal Git geçmişine eklemek yerine projenin dağıtım ve depolama politikasıyla yönet.
2. Android'de Expo native modülü ekle; CPU üzerinde modelin yüklenmesi, Türkçe sayı/tarih normalizasyonu, ses sentezi ve kontrollü dosya/PCM oynatmasını uygula. Önce kısa parça üret; iptal ve yaşam döngüsünü test et.
3. Tek APK içinde modelin gerçekten bulunmasını ve ilk açılışta ağ gerekmemesini doğrula. Yerleşik motor başarısızsa, aynı parçayı `expo-speech` ile cihazın seçili motoruna devret; hata ve olası kısmi tekrarları kullanıcıya dürüst göster.
4. Gerçek arm64 telefonlarda boş/uzun girdi, Türkçe işaretler, sayı ve tarih, düşük bellek, uygulama arka planı, Bluetooth, yarıda iptal, uçak modu, gecikme ve pil testleri yap. APK boyutunu ve cold/warm gecikmeyi ölç; kalitenin/model lisansının ürün koşullarına uyduğunu değerlendir.

Bu ortamda Java, Android SDK ve adb bulunmadığı için Kotlin değişiklikleri Android'de derlenmedi, APK üretilmedi ve fiziksel cihazda ses çalınmadı. `expo export` sadece JS paketlemesidir; native derleme ya da cihaz onayı değildir. Otomatik testler sahte TTS adaptörü ve kaynak kod kontrolüdür.
