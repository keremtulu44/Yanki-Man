#!/usr/bin/env node
/**
 * Android release imzalama hazırlığı.
 *
 * - SIGNING_KEYSTORE_BASE64 + SIGNING_PASSWORD varsa → kendi keystore'unla imzalar.
 * - Yoksa → Expo şablonunun debug keystore'u (test APK, doğrudan kurulabilir).
 *
 * Böylece APK üretimi hiçbir secret'a bağımlı kalmaz; secret eklenince otomatik
 * olarak üretim imzasına geçer.
 */
const fs = require('fs');
const path = require('path');

const androidApp = path.join(process.cwd(), 'android', 'app');
const gradlePath = path.join(androidApp, 'build.gradle');
const keystorePath = path.join(androidApp, 'release.keystore');

const b64 = (process.env.SIGNING_KEYSTORE_BASE64 || '').trim();
const pass = (process.env.SIGNING_PASSWORD || '').trim();
const alias = (process.env.SIGNING_ALIAS || 'yanki').trim();

let gradle = fs.readFileSync(gradlePath, 'utf8');

/** Bir bloğun gövdesini ve kapanış index'ini döndürür */
function blockRange(source, startIndex) {
  const open = source.indexOf('{', startIndex);
  if (open < 0) return null;
  let depth = 0;
  for (let i = open; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) return { open, close: i };
    }
  }
  return null;
}

function setReleaseSigning(configName) {
  const bt = gradle.indexOf('buildTypes');
  const rel = gradle.indexOf('release', bt);
  if (bt < 0 || rel < 0) throw new Error('build.gradle içinde release buildType bulunamadı');
  const range = blockRange(gradle, rel);
  if (!range) throw new Error('release bloğu çözümlenemedi');
  let block = gradle.slice(rel, range.close);
  if (/signingConfig\s+signingConfigs\.\w+/.test(block)) {
    block = block.replace(/signingConfig\s+signingConfigs\.\w+/, `signingConfig signingConfigs.${configName}`);
  } else {
    block = block.replace(/release\s*\{/, `release {\n            signingConfig signingConfigs.${configName}`);
  }
  gradle = gradle.slice(0, rel) + block + gradle.slice(range.close);
}

function addReleaseSigningConfig() {
  const sc = gradle.indexOf('signingConfigs');
  const snippet = `
        release {
            storeFile file('release.keystore')
            storePassword '${pass}'
            keyAlias '${alias}'
            keyPassword '${pass}'
        }`;
  if (sc < 0) {
    const and = gradle.indexOf('android {');
    gradle = gradle.slice(0, and) + `android {\n    signingConfigs {${snippet}\n    }\n` + gradle.slice(and + 'android {'.length);
    return;
  }
  const range = blockRange(gradle, sc);
  if (!range) throw new Error('signingConfigs bloğu çözümlenemedi');
  const body = gradle.slice(range.open, range.close);
  if (/release\s*\{/.test(body)) return;
  gradle = gradle.slice(0, range.close) + snippet + '\n    ' + gradle.slice(range.close);
}

const hasSecret = b64.length > 100 && pass.length > 0;

if (hasSecret) {
  const buf = Buffer.from(b64.replace(/\s/g, ''), 'base64');
  if (buf.length < 500) {
    console.warn('⚠️ SIGNING_KEYSTORE_BASE64 çözülemedi → debug imzasına düşülüyor.');
    setReleaseSigning('debug');
  } else {
    fs.writeFileSync(keystorePath, buf);
    addReleaseSigningConfig();
    setReleaseSigning('release');
    console.log(`✅ Release keystore kullanılacak (alias: ${alias}, ${buf.length} bayt)`);
  }
} else {
  setReleaseSigning('debug');
  console.log('ℹ️ Signing secret yok → debug keystore ile imzalanıyor (kurulabilir test APK).');
}

fs.writeFileSync(gradlePath, gradle);

// Doğrulama çıktısı
const check = fs.readFileSync(gradlePath, 'utf8');
const m = check.match(/release\s*\{[\s\S]{0,200}?signingConfig\s+signingConfigs\.(\w+)/);
console.log('release signingConfig →', m ? m[1] : 'BULUNAMADI');
if (!m) process.exit(1);
