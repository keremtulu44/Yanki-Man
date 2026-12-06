/**
 * CI'da `expo prebuild` sonrası Android projesinde gerekli yamalar.
 * - @react-native-voice/voice: AGP 8 "namespace" zorunluluğu + eski support-lib
 * - Manifest: appComponentFactory çakışmasını çöz (androidx kazanır)
 * - gradle.properties: jetifier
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

// 1) Voice kütüphanesi: 2019'dan kalma build.gradle tamamen yenilenir.
//    (jcenter kapalı, com.facebook.react:react-native:+ artık yayınlanmıyor,
//     package= özniteliği AGP 8'de hata veriyor, buildTools 28 kurulu değil)
const voiceGradle = path.join(
  'node_modules',
  '@react-native-voice',
  'voice',
  'android',
  'build.gradle'
);
const voiceManifest = path.join(
  'node_modules',
  '@react-native-voice',
  'voice',
  'android',
  'src',
  'main',
  'AndroidManifest.xml'
);

if (fs.existsSync(voiceGradle)) {
  fs.writeFileSync(
    voiceGradle,
    `apply plugin: 'com.android.library'

android {
    namespace "com.wenkesj.voice"
    compileSdkVersion rootProject.ext.compileSdkVersion

    defaultConfig {
        minSdkVersion rootProject.ext.minSdkVersion
        targetSdkVersion rootProject.ext.targetSdkVersion
    }

    compileOptions {
        sourceCompatibility JavaVersion.VERSION_17
        targetCompatibility JavaVersion.VERSION_17
    }
}

dependencies {
    implementation fileTree(dir: 'libs', include: ['*.jar'])
    implementation 'com.facebook.react:react-android'
    implementation 'androidx.annotation:annotation:1.7.1'
}
`
  );
  console.log('✓ voice build.gradle yenilendi');

  if (fs.existsSync(voiceManifest)) {
    let vm = fs.readFileSync(voiceManifest, 'utf8');
    vm = vm.replace(/\s*package="[^"]*"/, '');
    fs.writeFileSync(voiceManifest, vm);
    console.log('✓ voice manifest package= kaldırıldı');
  }
} else {
  console.log('· @react-native-voice/voice bulunamadı (atlandı)');
}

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
