# Yankı — Derleme & İmzalama Kılavuzu

> **Stack:** React Native (Expo 52 + Expo Router + TypeScript) → Android tek modül (`:app`), Gradle wrapper Expo prebuild ile üretilir.  
> **JDK:** 17 Temurin • **Runner:** ubuntu-24.04 • **minSdk 26 / compileSdk 37 / targetSdk 37**

## 1) Akış özeti
```
KOD (TS/JS) → git push main / v* tag
  → GitHub Actions (ubuntu-24.04)
    → test işi (PR + main/v* → salt-okunur, secretsiz)
    → release işi (sadece main / v* tag, needs: test, contents: write)
      → npx expo prebuild --clean → :app:assembleRelease (İMZSIZ)
      → zipalign -p -f 4 → apksigner sign → apksigner verify --print-certs
      → sha256sum → gh release create v<versionName> → Releases sayfasında APK
```

## 2) Yerel derleme
```bash
npm ci
npx tsc --noEmit
npm run build:android
# Expo prebuild → Android native yamaları → Gradle assembleRelease
# → android/app/build/outputs/apk/release/app-release-unsigned.apk
```
Not: Yerel `assembleRelease` imzasız üretir (signingConfig CI'da sökülür). Kurmak için debug APK kullan: `./gradlew assembleDebug`.

## 3) İmzalama düzeni
- `app/build.gradle` **içinde `signingConfig` YOK**. Gradle daima `*-unsigned.apk` üretir.
- **CI'da imzalanır:** `zipalign` → `apksigner sign` → `apksigner verify --print-certs`.
- **Alias workflow'da sabit:** `yanki`
- **Keystore & parola repoya yazılmaz**, sadece GitHub Secrets'ta:
  - `SIGNING_KEYSTORE_BASE64` — keystore dosyasının base64'ü
  - `SIGNING_PASSWORD` — hem keystore hem key parolası (aynı)

İmzalama komutları (workflow içindeki ile aynı):
```bash
zipalign -p -f 4 app-release-unsigned.apk app-release-aligned.apk
apksigner sign --ks release.keystore --ks-pass pass:$PASS --ks-key-alias yanki --key-pass pass:$PASS --out yanki-release.apk app-release-aligned.apk
apksigner verify --print-certs yanki-release.apk
apksigner verify --verbose yanki-release.apk
sha256sum yanki-release.apk
```

## 4) Secret adları
| Secret | İçerik |
|---|---|
| `SIGNING_KEYSTORE_BASE64` | `yanki.keystore` dosyasının `base64 -w0` çıktısı |
| `SIGNING_PASSWORD` | keystore & key parolası (tek parola) |

Alias: `yanki` (workflow'da sabit).

## 5) Keystore üretme (bir kez)

> **Yerel makinede (Linux/macOS/WSL):**

```bash
# 1) Keystore üret (RSA 2048, 10000 gün)
keytool -genkeypair -v \
  -keystore yanki.keystore \
  -alias yanki \
  -keyalg RSA -keysize 2048 \
  -validity 10000 \
  -storepass "BURAYA_GÜÇLÜ_PAROLA" \
  -keypass "BURAYA_GÜÇLÜ_PAROLA" \
  -dname "CN=Yankı, OU=Mobile, O=YankiMan, L=Istanbul, S=TR, C=TR"

# 2) Doğrula
keytool -list -v -keystore yanki.keystore -storepass "BURAYA_GÜÇLÜ_PAROLA" -alias yanki

# 3) Base64'e çevir (satır kırmadan)
base64 -w0 yanki.keystore > yanki.keystore.b64
# macOS: base64 -b 0 yanki.keystore > yanki.keystore.b64
cat yanki.keystore.b64  # bunu kopyalayacaksın

# 4) Orijinal keystore'u GÜVENLİ yerde yedekle, sonra sil (repoya ekleme!)
# cp yanki.keystore ~/yedek/yanki.keystore
# rm yanki.keystore yanki.keystore.b64
```

## 6) GitHub Secrets ekleme

1. GitHub → repo → **Settings → Secrets and variables → Actions** → **New repository secret**
2. **SIGNING_KEYSTORE_BASE64** → Name: `SIGNING_KEYSTORE_BASE64`, Secret: `yanki.keystore.b64` içeriğini yapıştır (tek satır, boşluk yok) → Add secret
3. **SIGNING_PASSWORD** → Name: `SIGNING_PASSWORD`, Secret: yukarıdaki parola → Add secret
4. Test: `git commit --allow-empty -m "test secrets"` → push → Actions → **Android CI** → release işi `Decode keystore` adımında `Keystore OK` görmeli.

> **ASLA** keystore'u, parolayı, token'ı repoya, workflow dosyasına, `.env`'e commit etme.

## 7) Sürümleme kuralları
- **applicationId / namespace sabit:** `com.yanki.app` (asla değişmez).
- **versionName:** `app.json` içinde `expo.version` → `1.0.0` → `1.0.1` → `1.1.0` gibi semver. Tag `v<versionName>` olarak oluşturulur.
- **versionCode:** `app.json` içinde `expo.android.versionCode` → her Release'te **+1** (Play Store zorunlu). İlk sürüm `1`, sonra `2`, `3`…
- **Tag zaten varsa:** workflow `vX.Y.Z` yerine `preview-X.Y.Z` prerelease'ine `--clobber` ile yükler.

Örnek bump:
```bash
# app.json: "version": "1.0.1", "versionCode": 2
git add app.json && git commit -m "chore: bump 1.0.1 vc2" && git push origin main
# → test → release → v1.0.1 Release + APK
```

## 8) Workflow dosyası
`.github/workflows/android.yml` — iki iş:
- **test:** PR + `main`/`v*` push, salt-okunur token, secret yok. `testDebugUnitTest` + `testReleaseUnitTest`.
- **release:** sadece `main` push veya `v*` tag, `needs: test`, `contents: write`. `assembleRelease` → zipalign/apksigner → `gh release create`.

```yaml
permissions:
  contents: read          # üst düzey
  # release işinde override: contents: write
concurrency:
  group: android-ci-${{ github.ref }}
  cancel-in-progress: false
```

## 9) Doğrulama
```bash
apksigner verify --print-certs yanki-release.apk
sha256sum yanki-release.apk
# CI loglarında aynı fingerprint + SHA256 görünmeli
```

## 10) Sık hatalar
- `SIGNING_KEYSTORE_BASE64` yok → `Decode keystore` adımında error.
- `alias` yanlış → `keytool -list -alias yanki` ile kontrol et, workflow'da `yanki` sabit.
- `versionCode` artmadı → Play Store “version code already exists” hatası.
- `*.apk` repoya eklendi → `.gitignore` engeller, `git rm --cached` ile temizle.
