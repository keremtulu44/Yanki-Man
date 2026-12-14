#!/usr/bin/env bash
set -euo pipefail

: > emulator-smoke.txt
PID=''
finish() {
  local rc=$?
  if [ "$rc" -ne 0 ]; then
    echo "::error::Emulator smoke failed ($rc)"
    tail -20 emulator-smoke.txt | while IFS= read -r line; do echo "::error::$line"; done
  fi
  if [ -n "$PID" ]; then adb logcat -d -v threadtime --pid="$PID" > emulator-app-logcat.txt 2>/dev/null || true; fi
}
trap finish EXIT

echo "workspace=${GITHUB_WORKSPACE:-$PWD}" | tee -a emulator-smoke.txt
APK=${APK_PATH:-}
if [ -z "$APK" ]; then APK=$(find "${GITHUB_WORKSPACE:-$PWD}/downloaded" -name '*.apk' -type f | head -1); fi
echo "apk=$APK" | tee -a emulator-smoke.txt
test -n "$APK"
test -f "$APK"
adb devices | tee -a emulator-smoke.txt
timeout 60 adb wait-for-device
adb shell input keyevent 82 || true
adb install -r "$APK" | tee -a emulator-smoke.txt
grep -q 'Success' emulator-smoke.txt
adb shell pm grant com.yanki.app android.permission.RECORD_AUDIO
adb shell pm grant com.yanki.app android.permission.POST_NOTIFICATIONS
adb logcat -c
adb shell am start -W -n com.yanki.app/.MainActivity | tee -a emulator-smoke.txt
for _ in $(seq 1 15); do
  PID=$(adb shell pidof com.yanki.app | tr -d '\r')
  if [ -n "$PID" ]; then break; fi
  sleep 1
done
test -n "$PID"
sleep 8
adb shell pidof com.yanki.app | grep -F "$PID" | tee -a emulator-smoke.txt
adb shell dumpsys activity activities | grep -F 'com.yanki.app/.MainActivity' | tee -a emulator-smoke.txt
adb shell dumpsys package com.yanki.app | grep -E 'versionCode=|versionName=' | tee -a emulator-smoke.txt
adb logcat -d -v threadtime --pid="$PID" > emulator-app-logcat.txt || true
if grep -iE 'FATAL EXCEPTION|SIGSEGV|fatal error' emulator-app-logcat.txt; then exit 1; fi
echo '✓ APK kuruldu, açıldı ve süreç/aktivite doğrulandı (Android 34 emülatör; Bluetooth fiziksel değildir).' | tee -a emulator-smoke.txt
