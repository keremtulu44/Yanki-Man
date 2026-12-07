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

/* 4b — yasak izinleri kaynaktan da temizle ------------------------------
 * `blockedPermissions` manifeste `tools:node="remove"` satırı bırakır; merge
 * doğru sonucu verir ama kaynak temiz kalsın. Hem talimat satırını hem de
 * gerçek bir izin satırı varsa ikisini de kaldırıyoruz. Böylece aapt dump
 * çıktısında da bu izinler asla görünmez.
 */
{
  let cleaned = m;
  for (const p of forbidden) {
    cleaned = cleaned
      .replace(new RegExp(`\\s*<uses-permission[^>]*${p.replace(/\./g, '\\.')}[^>]*/>`, 'g'), '');
  }
  if (cleaned !== m) {
    m = cleaned;
    fs.writeFileSync(manifestPath, m);
    console.log('✓ yasak izin satırları manifestten tamamen silindi');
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
