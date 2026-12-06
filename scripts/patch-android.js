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

/* 7 — queries: TTS servisi + konuşma tanıma ------------------------------ */
if (!m.includes('android.intent.action.TTS_SERVICE')) {
  const queries = `
    <queries>
      <intent>
        <action android:name="android.intent.action.TTS_SERVICE" />
      </intent>
      <intent>
        <action android:name="android.speech.RecognitionService" />
      </intent>
      <package android:name="com.google.android.googlequicksearchbox" />
      <package android:name="com.google.android.as" />
    </queries>`;
  m = m.replace('<application', `${queries}\n  <application`);
}

write(manifestPath, m);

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

const forbidden = ['android.permission.USE_EXACT_ALARM', 'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE'];
for (const p of forbidden) check(`izin kaldırıldı: ${p}`, !finalManifest.includes(p));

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
