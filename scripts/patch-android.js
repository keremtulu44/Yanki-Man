/**
 * CI'da `expo prebuild` sonrası Android projesinde gerekli yamalar.
 * - Manifest: appComponentFactory çakışmasını çöz (androidx kazanır)
 * - gradle.properties: jetifier + androidX
 *
 * Yerelde `npx expo prebuild` sonrası da çalıştırılabilir: `node scripts/patch-android.js`
 */
const fs = require('fs');
const path = require('path');

function must(p) {
  if (!fs.existsSync(p)) {
    console.error(`! bulunamadı: ${p}`);
    process.exit(1);
  }
  return fs.readFileSync(p, 'utf8');
}

function write(p, s) {
  fs.writeFileSync(p, s);
  console.log(`✓ ${p}`);
}

// 1) (eski voice kütüphanesi kaldırıldı — expo-speech-recognition kullanılıyor)

// 2) Manifest: tools:replace
const manifest = path.join('android', 'app', 'src', 'main', 'AndroidManifest.xml');
let m = must(manifest);
if (!m.includes('xmlns:tools')) {
  m = m.replace('<manifest', '<manifest xmlns:tools="http://schemas.android.com/tools"');
}
if (!m.includes('tools:replace')) {
  m = m.replace(
    '<application',
    '<application tools:replace="android:appComponentFactory" android:appComponentFactory="androidx.core.app.CoreComponentFactory" '
  );
}
write(manifest, m);

// 3) gradle.properties
const propsPath = path.join('android', 'gradle.properties');
let props = must(propsPath);
const wanted = ['android.enableJetifier=true', 'android.useAndroidX=true'];
for (const line of wanted) {
  const key = line.split('=')[0];
  if (!new RegExp(`^${key}=`, 'm').test(props)) {
    props = props.replace(/\s*$/, '\n') + line + '\n';
  }
}
write(propsPath, props);

// 4) Doğrulama
const checks = [
  [manifest, 'tools:replace'],
  [propsPath, 'android.enableJetifier=true'],
];
for (const [file, needle] of checks) {
  if (!fs.readFileSync(file, 'utf8').includes(needle)) {
    console.error(`! doğrulama başarısız: ${needle} (${file})`);
    process.exit(1);
  }
}
console.log('Android yamaları tamam.');
