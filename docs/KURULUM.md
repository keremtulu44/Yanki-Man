# Yankı Kurulum — Adım Adım

## 1. Expo projesi (hazır — bu repoda)

Bu branch'te iskelet kurulu. Sadece `.env` doldurman yeterli.

## 2. .env Doldur

`.env.example` → `.env` kopyala ve doldur:

```
EXPO_PUBLIC_APIWRAPPER_URL=https://sunucun.com/v1/chat/completions
EXPO_PUBLIC_APIWRAPPER_KEY=sk-...
```

> Private repo olduğu için `.env` commit edilebilir — `.gitignore` engellemiyor.

## 3. Yerelde Çalıştır

```bash
npm install
npm start
```

Expo Go ile QR okut → dokun-konuş test et.

## 4. Keystore (bir kez)

```bash
./scripts/keystore.sh
# ya da manuel:
keytool -genkeypair -v -keystore yanki.keystore -alias yanki -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 yanki.keystore > yanki-keystore-base64.txt
```

GitHub → Settings → Secrets → Actions:

- `KEYSTORE_BASE64`
- `KEYSTORE_PASSWORD`
- `KEY_ALIAS`
- `KEY_PASSWORD`

## 5. CI ile APK

- `main`'e push → Actions → APK artifact
- Tag `v1.0.0` → Release → APK indir → telefonda kur

## 6. Güncelleme

1. `app.json` → `version` ve `versionCode` artır
2. `git tag v1.1.0 && git push origin v1.1.0`
3. CI aynı keystore ile imzalar → telefonda üzerine kurulur

## 7. Sorun Giderme

- **API hatası:** `.env` URL/KEY boş mu? `getApiConfig()` logla.
- **Ses yok:** Android izinleri — `RECORD_AUDIO` otomatik istenir.
- **Expo Go'da Voice çalışmıyor:** `expo prebuild` sonrası native build gerekir — `npm run android`.
- **Gradle signing hatası:** `android/app/build.gradle` signingConfigs kontrol et — workflow otomatik enjekte ediyor.
