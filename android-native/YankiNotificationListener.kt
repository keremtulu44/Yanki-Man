package com.yanki.app

import android.service.notification.NotificationListenerService

/**
 * Yankı — bildirim erişimi yetkisi taşıyıcısı (temel yol / Path A için)
 *
 * AMAÇ: yalnız `MediaSessionManager.getActiveSessions(...)` yetkisini
 * taşımak. Yabancı session'ı bulup eşleşmeyen medya tuşunu
 * `MediaController.dispatchMediaButtonEvent` ile müziğe iletmek için
 * bildirim erişimi şarttır; bu sınıf o erişimin "anahtarı"dır.
 *
 * GİZLİLİK: bildirimler İŞLENMEZ, okunmaz, hiçbir yere gönderilmez.
 * Sistem servisi bağlar (`onListenerConnected`), sınıf boştadır. Gerçek
 * erişim her zaman Ayarlar → Bildirim erişimi ekranından kullanıcı
 * tarafından verilir/kaldırılır; servis bunu yalnızca
 * `enabled_notification_listener` satırından okur.
 *
 * Gerekli manifest kaydı (scripts/patch-android.js ekler):
 * <service android:name=".YankiNotificationListener"
 *          android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE"
 *          android:exported="true">
 *   <intent-filter>
 *     <action android:name="android.service.notification.NotificationListenerService" />
 *   </intent-filter>
 * </service>
 */
class YankiNotificationListener : NotificationListenerService()
