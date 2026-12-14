/**
 * CI'da `expo prebuild` sonrası Android projesinde gerekli yamalar ve denetim.
 *
 * 1) AndroidManifest: appComponentFactory çakışması (androidx kazanır)
 * 2) gradle.properties: jetifier + androidX
 * 3) Fontların APK'ya gerçekten kopyalandığını doğrula (assets/fonts)
 * 4) Bildirim için gerekli izinlerin manifestte olduğunu doğrula
 * 5) Ağ izni (INTERNET) var mı?  — eksikse API çağrıları sessizce düşer
 * 6) Cleartext traffic ayarı (kullanıcı kendi http sunucusunu girebilir)
 * 7) "queries" bloğunun TTS + konuşma tanıma için var olduğunu doğrula
 * 8) Yeni mimari (RN 0.76) + Hermes derleme ipuçları
 * 1c) Medya tuşu teşhis alıcısı (MediaKeyDiagReceiver)
 * 1d) Yakalama servisi (YankiMediaService) + bildirim erişimi anahtarı
 *     (YankiNotificationListener) — manifest kaydı + kaynak kopya
 * 1e) MainActivity: YankiMediaService.startIfReady (onCreate + onResume)
 *
 * Her adım sonunda `✓` / `!` loglanır. Hata: exit 1.
 */
const fs = require('fs');
const path = require('path');

const results = [];
function must(p) {
  if (!fs.existsSync(p)) {
    console.error(`! bulunamadı: ${p}`);
    process.exit(1);
  }
  return fs.readFileSync(p, 'utf8');
}
function write(p, s) {
  fs.writeFileSync(p, s);
  console.log(`✓ ${p} güncellendi`);
}
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '!'} ${name}${detail ? ` — ${detail}` : ''}`);
}

const manifestPath = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let m = must(manifestPath);

/* 1 — appComponentFactory çakışması ------------------------------------- */
if (!m.includes('xmlns:tools')) {
  m = m.replace('<manifest', '<manifest xmlns:tools="http://schemas.android.com/tools"');
}
if (!m.includes('tools:replace')) {
  m = m.replace(
    '<application',
    '<application tools:replace="android:appComponentFactory" android:appComponentFactory="androidx.core.app.CoreComponentFactory" '
  );
}

/* 5 — INTERNET izni ------------------------------------------------------ */
if (!m.includes('android.permission.INTERNET')) {
  m = m.replace(
    '<uses-permission android:name="android.permission.RECORD_AUDIO"/>',
    '<uses-permission android:name="android.permission.RECORD_AUDIO"/>\n  <uses-permission android:name="android.permission.INTERNET"/>'
  );
  if (!m.includes('android.permission.INTERNET')) {
    // RECORD_AUDIO yok: manuel ekle
    m = m.replace('<uses-permission', '<uses-permission android:name="android.permission.INTERNET"/>\n  <uses-permission');
  }
}

/* 6 — cleartext (kullanıcı http sunucusu girebilir) ---------------------- */
if (!/android:usesCleartextTraffic="true"/.test(m)) {
  m = m.replace('<application', '<application android:usesCleartextTraffic="true"');
}

/* 7 — queries: TTS servisi + konuşma tanıma ------------------------------
 * ÖNEMLİ: Manifest'te yalnızca BİR <queries> öğesi olabilir. Expo prebuild
 * kendi <queries> bloğunu (http/VIEW intent) zaten yazıyor; ikinci bir blok
 * eklemek AAPT2'de "multiple <queries> elements" hatası verir. Bu yüzden
 * mevcut bloğun içine enjekte ediyoruz, yoksa yenisini açıyoruz.
 */
if (!m.includes('android.intent.action.TTS_SERVICE')) {
  const inner = `    <intent>
      <action android:name="android.intent.action.TTS_SERVICE" />
    </intent>
    <intent>
      <action android:name="android.speech.RecognitionService" />
    </intent>
    <package android:name="com.google.android.googlequicksearchbox" />
    <package android:name="com.google.android.as" />
`;
  if (/<queries>/.test(m)) {
    m = m.replace(/<queries>/, `<queries>\n${inner}`);
  } else {
    m = m.replace('<application', `  <queries>\n${inner}  </queries>\n\n  <application`);
  }
}

/* 7b — <queries> bloklarını tekilleştir --------------------------------
 * Kaynak manifestte birden çok <queries> geçerli XML'dir ve manifest merger
 * bunları birleştirir; ancak temiz ve deterministik kalsın diye blokları tek
 * blokta toplayıp tamamen aynı olan öğeleri atıyoruz.
 */
{
  const blockRe = /<queries>([\s\S]*?)<\/queries>/g;
  const blocks = [...m.matchAll(blockRe)];
  if (blocks.length > 1) {
    /** Bir <queries> gövdesini tek tek öğelere ayır. */
    const elements = (body) => {
      const out = [];
      let i = 0;
      while (i < body.length) {
        const open = body.indexOf('<', i);
        if (open < 0) break;
        // self-closing <package ... />
        const selfClose = /^<([A-Za-z]+)\b[^>]*\/>/.exec(body.slice(open));
        if (selfClose) {
          out.push({ tag: selfClose[1], text: selfClose[0] });
          i = open + selfClose[0].length;
          continue;
        }
        const tagName = /^<([A-Za-z]+)/.exec(body.slice(open));
        if (!tagName) { i = open + 1; continue; }
        const closeTag = `</${tagName[1]}>`;
        const closeIdx = body.indexOf(closeTag, open);
        if (closeIdx < 0) { i = open + 1; continue; }
        out.push({ tag: tagName[1], text: body.slice(open, closeIdx + closeTag.length) });
        i = closeIdx + closeTag.length;
      }
      return out;
    };

    const norm = (t) => t.replace(/\s+/g, ' ').replace(/>\s+</g, '><').replace(/\s*\/>/, '/>').trim();
    const byTag = new Map(); // tag -> Set(normalized)
    const ordered = [];      // ilk görülme sırası
    for (const b of blocks) {
      for (const el of elements(b[1])) {
        if (!byTag.has(el.tag)) { byTag.set(el.tag, new Set()); ordered.push(el.tag); }
        const key = norm(el.text);
        if (!byTag.get(el.tag).has(key)) {
          byTag.get(el.tag).add(key);
        }
      }
    }
    // yeniden üret
    const lines = [];
    const emitted = new Set();
    for (const b of blocks) {
      for (const el of elements(b[1])) {
        const key = el.tag + '::' + norm(el.text);
        if (emitted.has(key)) continue;
        emitted.add(key);
        lines.push('    ' + norm(el.text));
      }
    }
    const single = `  <queries>\n${lines.join('\n')}\n  </queries>`;
    let first = true;
    m = m.replace(blockRe, () => { if (first) { first = false; return single; } return ''; });
    m = m.replace(/\n{3,}/g, '\n\n');
    fs.writeFileSync(manifestPath, m);
    console.log(`✓ ${blocks.length} <queries> bloğu birleştirildi · ${lines.length} öğe`);
  }
  const tagsNow = (m.match(/<queries>/g) || []).length;
  check('tek <queries> bloğu', tagsNow <= 1, `${tagsNow} adet`);
}

/* 3 — gömülü fontlar ----------------------------------------------------- */
const fontsDir = path.join('android', 'app', 'src', 'main', 'assets', 'fonts');
const wanted = ['ionicons.ttf', 'Manrope_400Regular.ttf', 'Manrope_700Bold.ttf', 'Manrope_800ExtraBold.ttf'];
for (const f of wanted) {
  check(`font gömülü: ${f}`, fs.existsSync(path.join(fontsDir, f)));
}

/* 4 — kritik izinler ----------------------------------------------------- */
const finalManifest = fs.readFileSync(manifestPath, 'utf8');
const required = [
  'android.permission.INTERNET',
  'android.permission.RECORD_AUDIO',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.SCHEDULE_EXACT_ALARM',
  'android.permission.RECEIVE_BOOT_COMPLETED',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.MODIFY_AUDIO_SETTINGS',
  'android.permission.WAKE_LOCK',
  'android.permission.VIBRATE',
  // API 34+: mikrofon FGS tipi bu izni manifestte ister (app.json'dan gelir)
  'android.permission.FOREGROUND_SERVICE_MICROPHONE',
  // Gelişmiş yakalama yolu: pm grant manifest bildirimi olmadan çalışmaz
  'android.permission.SET_MEDIA_KEY_LISTENER',
];
for (const p of required) check(`izin: ${p}`, finalManifest.includes(p));

/**
 * Yasak izinler.
 * `app.json` → `android.blockedPermissions` prebuild sırasında izni SİLMEZ;
 * manifeste `<uses-permission ... tools:node="remove"/>` biçiminde bir satır
 * yazar. Manifest merge bunu kaldırma talimatı olarak uygular, yani kaynak
 * metinde ad geçer. Bu yüzden "ad var mı" yerine "kaldırma talimatı mı" ve
 * "gerçek izin satırı mı" ayrımını yapıyoruz.
 */
const forbidden = [
  'android.permission.USE_EXACT_ALARM',
  'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE',
];
const perms = [...finalManifest.matchAll(/<uses-permission\b[^>]*>/g)].map((x) => x[0]);
for (const p of forbidden) {
  const line = perms.find((l) => l.includes(p));
  const removed = !line || /tools:node\s*=\s*"remove"/.test(line);
  const viaManifest = !line
    ? 'sessiz (blockedPermissions ile kaldırılmamış)'
    : /tools:node\s*=\s*"remove"/.test(line)
    ? 'tools:node="remove"'
    : 'AKTİF';
  check(`yasak izin etkisiz: ${p}`, removed, viaManifest);
}

/* 4b — yasak izinlerin GERÇEK satırlarını kaynaktan temizle ---------------
 * `blockedPermissions` manifeste `tools:node="remove"` talimat satırı yazar.
 * BU SATIRLAR KORUNUR: kütüphane (AAR) manifestleri READ/WRITE_EXTERNAL_STORAGE
 * gibi izinler bildirir; talimat merge sırasında onları da kaldırır. Talimatı
 * silmek APK'ya izin sızdırır (CI aapt denetimi yakaladı). Yalnız gerçek
 * (talimatsız) izin satırları silinir.
 */
{
  let cleaned = m;
  for (const p of forbidden) {
    cleaned = cleaned.replace(
      new RegExp(
        `\\s*<uses-permission(?![^>]*tools:node\\s*=\\s*"remove")[^>]*${p.replace(/\./g, '\\.')}[^>]*/>`,
        'g',
      ),
      '',
    );
  }
  if (cleaned !== m) {
    m = cleaned;
    fs.writeFileSync(manifestPath, m);
    console.log('✓ yasak izin gerçek satırları silindi (tools:node talimatları korundu)');
  }
}

/* 1c — medya tuşu teşhis alıcısı ----------------------------------------
 *
 * GERÇEK native kod ekler (isim benzerliği değil): Kotlin sınıfını projeye
 * kopyalar ve manifeste receiver olarak kaydeder.
 *
 * DÜRÜST UYARI: Android 5.0+ ACTION_MEDIA_BUTTON sıralı broadcast'tir;
 * öncelikli MediaSession'a gider ve manifest alıcısı çoğu zaman ÇAĞRILMAZ.
 * Bu alıcının sessiz kalması "tuş gelmiyor" kanıtı DEĞİLDİR. Cihazda
 * ölçülmesi gerekir.
 *
 * Bu alıcı hiçbir ses KAYDETMEZ, yalnız olay türü + zaman yazar.
 */
{
  const pkg = 'com.yanki.app';
  const pkgPath = pkg.split('.').join(path.sep);
  const kotlinSrc = path.join('android-native', 'MediaKeyDiagReceiver.kt');
  const destDir = path.join('android', 'app', 'src', 'main', 'java', pkgPath);
  const destFile = path.join(destDir, 'MediaKeyDiagReceiver.kt');

  if (fs.existsSync(kotlinSrc)) {
    fs.mkdirSync(destDir, { recursive: true });
    fs.copyFileSync(kotlinSrc, destFile);
    check('teşhis alıcısı kaynağa kopyalandı', fs.existsSync(destFile));

    // Manifest'e receiver ekle (zaten varsa tekrar ekleme)
    const receiverXml = `    <receiver
        android:name=".MediaKeyDiagReceiver"
        android:exported="true"
        android:enabled="true">
      <intent-filter android:priority="0">
        <action android:name="android.intent.action.MEDIA_BUTTON" />
        <action android:name="android.intent.action.ASSIST" />
        <!-- Kulaklık/BT ayrılması: sıralı olmayan broadcast → GÜVENİLİR çalışır -->
        <action android:name="android.media.AUDIO_BECOMING_NOISY" />
      </intent-filter>
    </receiver>`;
    if (!m.includes('MediaKeyDiagReceiver')) {
      // </application> hemen öncesine ekle
      m = m.replace(/\s*<\/application>/, `\n${receiverXml}\n  </application>`);
      fs.writeFileSync(manifestPath, m);
      console.log('✓ MediaKeyDiagReceiver manifeste eklendi');
    } else {
      console.log('ℹ MediaKeyDiagReceiver zaten manifestte');
    }
    check('teşhis alıcısı manifestte', m.includes('MediaKeyDiagReceiver'));
    // GÜVENLİK: bu alıcı hiçbir izin istememeli
    check(
      'teşhis alıcısı ek izin istemiyor',
      !/MediaKeyDiagReceiver[\s\S]{0,400}?<uses-permission/.test(m)
    );
  } else {
    // Kaynak yoksa derlemeyi kırmayalım ama SESSİZ de geçmeyelim.
    console.warn('⚠ android-native/MediaKeyDiagReceiver.kt bulunamadı — teşhis alıcısı eklenmedi');
  }
}

/* 1d — yakalama servisi + bildirim erişimi anahtarı ------------------------
 *
 * YankiMediaService: her zaman açık FGS (mikrofon tipi) + iki medya tuşu
 * yolu (setOnMediaKeyListener / MediaSession). YankiNotificationListener:
 * yalnız `getActiveSessions` yetkisi — eşleşmeyen tuşun müziğe iletilmesi
 * için bildirim erişimi gerekir (Ayarlar → Bildirim erişimi).
 *
 * DİKKAT: `BIND_NOTIFICATION_LISTENER_SERVICE` yalnız <service
 * android:permission="..."> NİTELİĞİ olarak kullanılır; <uses-permission>
 * olarak İSTENMEZ (yasak izin listesiyle çakışmaz — o liste yalnız
 * uses-permission satırlarını temizler).
 */
{
  const pkg = 'com.yanki.app';
  const pkgPath = pkg.split('.').join(path.sep);
  const destDir = path.join('android', 'app', 'src', 'main', 'java', pkgPath);

  // Kotlin helper/receiver used by the foreground service for TTS, bounded
  // reply capture, and a wake-up alarm at due time.
  for (const file of ['YankiReminderVoice.kt', 'YankiReminderAi.kt', 'YankiReminderAiModule.kt', 'YankiTtsEngine.kt', 'YankiTtsModule.kt', 'YankiTtsPackage.kt']) {
    const source = path.join('android-native', file);
    const destination = path.join(destDir, file);
    if (fs.existsSync(source)) {
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(source, destination);
      check(`${file} kaynağa kopyalandı`, fs.existsSync(destination));
    } else {
      check(`${file} kaynağa kopyalandı`, false, 'kaynak dosya yok');
    }
  }

  const entries = [
    {
      file: 'YankiMediaService.kt',
      marker: '.YankiMediaService',
      xml: `    <service
        android:name=".YankiMediaService"
        android:exported="false"
        android:foregroundServiceType="microphone" />`,
    },
    {
      file: 'YankiReminderAlarmReceiver.kt',
      marker: '.YankiReminderAlarmReceiver',
      xml: `    <receiver
        android:name=".YankiReminderAlarmReceiver"
        android:exported="false" />`,
    },
    {
      file: 'YankiNotificationListener.kt',
      marker: '.YankiNotificationListener',
      xml: `    <service
        android:name=".YankiNotificationListener"
        android:exported="true"
        android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
      <intent-filter>
        <action android:name="android.service.notification.NotificationListenerService" />
      </intent-filter>
    </service>`,
    },
  ];

  for (const e of entries) {
    const src = path.join('android-native', e.file);
    const dest = path.join(destDir, e.file);
    if (fs.existsSync(src)) {
      fs.mkdirSync(destDir, { recursive: true });
      fs.copyFileSync(src, dest);
      check(`${e.file} kaynağa kopyalandı`, fs.existsSync(dest));
    } else {
      console.warn(`⚠ android-native/${e.file} bulunamadı — kopyalanmadı`);
    }
    if (!m.includes(e.marker)) {
      m = m.replace(/\s*<\/application>/, `\n${e.xml}\n  </application>`);
      fs.writeFileSync(manifestPath, m);
      console.log(`✓ ${e.marker} manifeste eklendi`);
    }
    check(`${e.marker} manifestte`, m.includes(e.marker));
  }

  // Servis tipi denetimi: API 34+ startForeground(microphone) ile eşleşmeli
  check(
    'YankiMediaService foregroundServiceType=microphone',
    /<service[^>]*\.YankiMediaService[^>]*foregroundServiceType="microphone"/.test(m.replace(/\n/g, ' ')),
  );
}

/* 1e — MainActivity: servisi açılıştan başlat ------------------------------
 *
 * onCreate (super.onCreate(null) sonrası) + onResume (izin sonradan
 * verildiğinde diyalog dönüşünde de başlasın). startIfReady idempotent'tir
 * ve RECORD_AUDIO yoksa başlatmaz (API 34+ crash döngüsü önlenir).
 */
{
  const pkgPath = 'com.yanki.app'.split('.').join(path.sep);
  const mainPath = path.join('android', 'app', 'src', 'main', 'java', pkgPath, 'MainActivity.kt');
  if (fs.existsSync(mainPath)) {
    let src = fs.readFileSync(mainPath, 'utf8');
    const before = src;

    if (!src.includes('YankiMediaService.startIfReady')) {
      // 1) onCreate: super.onCreate(null) hemen sonrası
      if (src.includes('super.onCreate(null)')) {
        src = src.replace(
          'super.onCreate(null)',
          'super.onCreate(null)\n    YankiMediaService.startIfReady(this)',
        );
      } else {
        console.warn('! MainActivity: super.onCreate(null) çapası bulunamadı');
      }

      // 2) onResume: yoksa ekle, varsa çağrıyı içine al
      if (/override fun onResume\(/.test(src)) {
        src = src.replace(
          /override fun onResume\(\) \{\n(\s*)super\.onResume\(\)/,
          (m0, ind) => `override fun onResume() {\n${ind}super.onResume()\n${ind}YankiMediaService.startIfReady(this)`,
        );
      } else {
        const anchor = '  /**\n   * Returns the name of the main component';
        const method = [
          '  override fun onResume() {',
          '    super.onResume()',
          '    YankiMediaService.startIfReady(this)',
          '  }',
          '',
          '',
        ].join('\n');
        if (src.includes(anchor)) {
          src = src.replace(anchor, method + anchor);
        } else {
          // son çare: sınıfın kapanışından önce ekle
          src = src.replace(/\n}\s*$/, `\n${method}}\n`);
        }
      }

      if (src !== before) {
        fs.writeFileSync(mainPath, src);
        console.log('✓ MainActivity: YankiMediaService.startIfReady eklendi');
      }
    }
    check('MainActivity servis başlatıyor', src.includes('YankiMediaService.startIfReady'));
    check('MainActivity onResume çağırıyor', /override fun onResume[\s\S]{0,200}YankiMediaService\.startIfReady/.test(src));
  } else {
    console.warn('⚠ MainActivity.kt bulunamadı — servis başlatma enjeksiyonu atlandı');
    check('MainActivity servis başlatıyor', false, 'dosya yok');
  }
}

/* 1f — native Android engine selection for foreground + service TTS -------- */
{
  const pkgPath = 'com.yanki.app'.split('.').join(path.sep);
  const applicationPath = path.join('android', 'app', 'src', 'main', 'java', pkgPath, 'MainApplication.kt');
  if (fs.existsSync(applicationPath)) {
    let src = fs.readFileSync(applicationPath, 'utf8');
    if (!src.includes('YankiTtsPackage()')) {
      src = src.replace(/(val packages = PackageList\(this\)\.packages)/, '$1\n            packages.add(YankiTtsPackage())');
      fs.writeFileSync(applicationPath, src);
    }
    check('YankiTtsPackage React Native kaydı', src.includes('packages.add(YankiTtsPackage())'));
  } else check('YankiTtsPackage React Native kaydı', false, 'MainApplication.kt yok');
  check('Android TTS servis görünürlüğü', m.includes('android.intent.action.TTS_SERVICE'));
}

/* 1g — Maven Central mirror: avoids transient repo.maven.apache.org 429s. */
{
  const mirror = 'https://maven-central.storage-download.googleapis.com/maven2';
  const buildPath = path.join('android', 'build.gradle');
  let build = must(buildPath);
  if (!build.includes(mirror)) {
    build = build.replace(/^(\s*)mavenCentral\(\)/gm, `$1maven { url '${mirror}' }\n$1mavenCentral()`);
    write(buildPath, build);
  }
  check('Gradle Maven Central mirror (buildscript + app)', build.split(mirror).length - 1 >= 2);
  const settingsPath = path.join('android', 'settings.gradle');
  let settings = must(settingsPath);
  if (!settings.includes(mirror)) {
    settings = settings.replace(/pluginManagement\s*\{/, `pluginManagement {\n    repositories {\n        google()\n        maven { url '${mirror}' }\n        mavenCentral()\n        gradlePluginPortal()\n    }`);
    write(settingsPath, settings);
  }
  check('Gradle plugin Maven Central mirror', settings.includes(mirror));
}

/* 2 — gradle.properties ------------------------------------------------- */
const propsPath = path.join('android', 'gradle.properties');
let props = must(propsPath);
for (const line of ['android.enableJetifier=true', 'android.useAndroidX=true']) {
  const key = line.split('=')[0];
  if (!new RegExp(`^${key}=`, 'm').test(props)) {
    props = props.replace(/\s*$/, '\n') + line + '\n';
  }
}
write(propsPath, props);

/* 8 — Hermes + yeni mimari bilgisi (bilgi amaçlı, derlemeyi engellemez) - */
{
  const hermes = /hermesEnabled\s*=\s*true/i.test(props);
  const newArch = /newArchEnabled\s*=\s*(true|false)/i.exec(props);
  console.log(`ℹ Hermes: ${hermes ? 'etkin' : 'devre dışı'} · yeni mimari: ${newArch ? newArch[1] : 'varsayılan'}`);
}

/* Özet ------------------------------------------------------------------ */
const failed = results.filter((r) => !r.ok);
if (failed.length) {
  console.error(`\n✗ ${failed.length} kontrol başarısız: ${failed.map((f) => f.name).join(', ')}`);
  process.exit(1);
}
console.log(`\nAndroid yamaları tamam — ${results.length} kontrol geçti.`);
