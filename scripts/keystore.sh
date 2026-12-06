#!/bin/bash
# Yankı - Keystore oluşturma ve Base64'e çevirme
# Kullanım: ./scripts/keystore.sh

set -e

echo "🔔 YANKI - Keystore Oluşturucu"
echo "=============================="

if [ -f "yanki.keystore" ]; then
  echo "⚠️  yanki.keystore zaten var. Üzerine yazılmayacak."
  exit 1
fi

echo ""
echo "Adım 1: Keystore oluşturuluyor..."
keytool -genkeypair -v -keystore yanki.keystore -alias yanki -keyalg RSA -keysize 2048 -validity 10000

echo ""
echo "Adım 2: Base64'e çevriliyor..."
if command -v base64 &> /dev/null; then
  # Linux/Mac
  base64 -w 0 yanki.keystore > yanki-keystore-base64.txt 2>/dev/null || base64 yanki.keystore | tr -d '\n' > yanki-keystore-base64.txt
  echo "✅ yanki-keystore-base64.txt oluşturuldu"
  echo ""
  echo "GitHub Secrets'a ekle:"
  echo "  KEYSTORE_BASE64 = $(wc -c < yanki-keystore-base64.txt) karakter"
  echo "  KEYSTORE_PASSWORD = <keystore şifresi>"
  echo "  KEY_ALIAS = yanki"
  echo "  KEY_PASSWORD = <key şifresi>"
else
  echo "base64 komutu yok - PowerShell ile dene:"
  echo '[Convert]::ToBase64String([IO.File]::ReadAllBytes("yanki.keystore")) | Out-File yanki-keystore-base64.txt'
fi

echo ""
echo "⚠️  yanki.keystore dosyasını GÜVENLİ YERE YEDEKLE (USB, şifre yöneticisi)"
echo "Kaybedersen güncelleme yapamazsın!"
