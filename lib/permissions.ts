/**
 * Yankı — izinler (Android gerçekleri)
 *
 * Araştırma özeti (2026-12):
 *  • POST_NOTIFICATIONS (Android 13+): çalışma zamanı izni. Bildirim izni
 *    verilmezse hatırlatıcı planlanır ama GÖRÜNMEZ. İzin sadece bir kez
 *    sorulabilir; ikinci redden sonra sistem diyaloğu açılmaz → Ayarlar'a
 *    yönlendirmek gerekir.
 *  • SCHEDULE_EXACT_ALARM (Android 12+): Android 14'te yeni kurulumlarda
 *    VARSAYILAN OLARAK REDDEDİLİR. "Alarms & reminders" özel erişimi ayrı
 *    bir Ayarlar sayfasıdır; `ACTION_REQUEST_SCHEDULE_EXACT_ALARM` ile açılır.
 *    USE_EXACT_ALARM yalnızca çalar saat/takvim uygulamaları içindir (Play
 *    politikası) — bu yüzden MANİFESTTEN ÇIKARILDI.
 *  • RECORD_AUDIO: konuşma tanıma modülü kendi sorar (expo-speech-recognition).
 *  • Bildirim kanalları: Android 8+ kanal önem derecesi kilitlenir; ilk
 *    oluşturmada doğru ayarlamak gerekir.
 */
import * as Notifications from 'expo-notifications';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

export type PermissionStatus = 'granted' | 'denied' | 'undetermined';

export interface PermissionSnapshot {
  notifications: PermissionStatus;
  /** Android 12+ "Alarms & reminders"; iOS'ta her zaman true */
  exactAlarms: boolean;
  /** Bildirimler kapalıysa sistem ayarlarına gitmek için */
  notificationsBlocked: boolean;
}

/* --------------------------------------------------------- bildirim izni --- */

export async function getNotificationStatus(): Promise<PermissionStatus> {
  try {
    const { status, canAskAgain } = await Notifications.getPermissionsAsync();
    if (status === 'granted') return 'granted';
    return canAskAgain ? 'undetermined' : 'denied';
  } catch {
    return 'undetermined';
  }
}

/**
 * Bildirim iznini ister. Android'de önce kanalları hazırlar.
 * Döner: izin verildi mi.
 */
export async function requestNotifications(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      /*
       * KİLİT EKRANI GİZLİLİĞİ — düzeltildi.
       *
       * Önceden `yanki-reminders` kanalı `PUBLIC` idi: hatırlatıcı metni
       * (çoklukla kişisel bir not) kilit ekranında TAM görünürdü; telefon
       * masadayken yanındaki kişi okuyabilirdi. `yanki-alerts` ise hiç
       * ayarlanmamıştı (platform varsayılanı).
       *
       * Artık ikisi de `PRIVATE`: bildirim gelir (başlık/uygulama görünür),
       * içerik yalnız kilit açılınca okunur. Hatırlatıcının kaçmaması için
       * ses + titreşim KORUNUYOR.
       */
      await Notifications.setNotificationChannelAsync('yanki-reminders', {
        name: 'Hatırlatıcılar',
        description: 'Zamanlanmış hatırlatıcılar ve rutin bildirimleri',
        importance: Notifications.AndroidImportance.HIGH,
        // Ses + titreşim: hatırlatıcının kaçmaması için (gizlilikle çelişmiyor)
        sound: 'default',
        vibrationPattern: [0, 250, 180, 250],
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
        bypassDnd: false,
      });
      await Notifications.setNotificationChannelAsync('yanki-alerts', {
        name: 'Gözlemci uyarıları',
        description: 'Takip ettiğin konularda değişim olduğunda',
        importance: Notifications.AndroidImportance.DEFAULT,
        sound: 'default',
        // Takip konusu kişisel olabilir → kilit ekranında içerik gizli.
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
      });
    }
    if (Platform.OS === 'ios') {
      // iOS'ta kanal yok; izin isteği aşağıda.
    }
    const current = await Notifications.getPermissionsAsync();
    if (current.status === 'granted') return true;
    if (!current.canAskAgain) return false;
    const asked = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true, allowDisplayInCarPlay: false, allowCriticalAlerts: false },
    });
    return asked.status === 'granted';
  } catch {
    return false;
  }
}

/* ------------------------------------------------------ tam saat izni --- */

/**
 * Android 14+ "Alarms & reminders" özel erişimi.
 * expo-notifications izin verilmezse alarmı INEXACT olarak kurar
 * (uygulama kapalıyken birkaç dakika gecikebilir). Bunu kullanıcıya söyleriz.
 *
 * DİKKAT: "granted" varsayımıyla yola çıkmıyoruz; ayrı bir sistem ayarıdır ve
 * JS'ten doğrudan sorgulanamaz. Kullanıcıyı Ayarlar'a yönlendiriyoruz ve
 * hatırlatıcıyı her durumda kuruyoruz (inexact fallback).
 */
export async function canScheduleExactAlarms(): Promise<boolean | null> {
  if (Platform.OS !== 'android') return true;
  // Doğrudan sorgu API'si yok; erişim var VARSAYIMI ile gitmek yanlış olur.
  // Ayarlar sayfasını bir kez göstermek en dürüst yol.
  return null;
}

/** Android "Alarms & reminders" sayfasını açar. */
export async function openExactAlarmSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('android.settings.REQUEST_SCHEDULE_EXACT_ALARM', [
      { key: 'package', value: 'com.yanki.app' },
    ]);
    return true;
  } catch {
    try {
      await Linking.sendIntent('android.settings.APPLICATION_DETAILS_SETTINGS', [
        { key: 'package', value: 'com.yanki.app' },
      ]);
      return true;
    } catch {
      return false;
    }
  }
}

/** Uygulamanın sistem Ayarlar sayfası (izinler buradan değişir). */
export async function openAppSettings(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.APPLICATION_DETAILS_SETTINGS', [
        { key: 'package', value: 'com.yanki.app' },
      ]);
      return true;
    } catch {}
  }
  try {
    await Linking.openSettings();
    return true;
  } catch {
    return false;
  }
}

/** Türkçe için cihazın konuşma tanıma paketi kurulu mu (Android). */
export async function openSpeechRecognitionSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    // Google uygulaması → ses ayarları (tanıma servisi)
    await Linking.sendIntent('com.google.android.googlequicksearchbox.GOOGLE_SEARCH_SETTINGS');
    return true;
  } catch {
    return openAppSettings();
  }
}

/** Cihazdaki TTS dil paketini indirme ekranı (Google Konuşma Sentezi). */
export async function openTtsInstallScreen(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('com.android.settings.TTS_SETTINGS');
    return true;
  } catch {
    return openAppSettings();
  }
}

/**
 * Android "Notification access" sayfası — `YankiNotificationListener`'ın
 * etkinleşmesi kullanıcı onayı ister (temel yakalama yolunun tuş iletimi
 * için gerekli). Sistem sayfası açılır; Yankı bildirimleri OKUMAZ.
 */
export async function openNotificationListenerSettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('android.settings.ACTION_NOTIFICATION_LISTENER_SETTINGS');
    return true;
  } catch {
    return openAppSettings();
  }
}

/**
 * Samsung (One UI) "Asla uyutulmayacak" uygulama listesi — arka plan
 * pil muafiyeti. Araştırma (2026-12): deeplink
 * `com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY` +
 * `activity_type=2` doğrudan o listeyi açar; bulunamazsa uygulama
 * ayarları sayfasına düşer (pil bölümü oradadır).
 */
export async function openSamsungBatterySettings(): Promise<boolean> {
  if (Platform.OS !== 'android') return false;
  try {
    await Linking.sendIntent('com.samsung.android.sm.ACTION_OPEN_CHECKABLE_LISTACTIVITY', [
      { key: 'activity_type', value: '2' },
    ]);
    return true;
  } catch {
    return openAppSettings();
  }
}

/* --------------------------------------------------------------- özet --- */

export async function snapshot(): Promise<PermissionSnapshot> {
  const notifications = await getNotificationStatus();
  const exactAlarms = (await canScheduleExactAlarms()) ?? false;
  return {
    notifications,
    exactAlarms,
    notificationsBlocked: notifications === 'denied',
  };
}
