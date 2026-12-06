/**
 * Yankı — yazı tipi ve simge yükleme
 *
 * İki katmanlı güvence:
 *  1. `app.json` → expo-font plugin: Manrope + Ionicons APK'nın içine gömülür
 *     (cihazda ilk açılışta ağ/font servisi beklenmez).
 *  2. Buradaki `useFonts`: yine de yükler; gömme çalışmazsa yedek.
 *
 * ÖNEMLİ: Metin tipleri `fonts.ts` içinde `loadAsync` ile yüklendiğinde RN
 * Android'de aile adı "Manrope_800ExtraBold" olur; gömülü fontta ise dosya adı
 * tabanı ("Manrope-800ExtraBold" gibi) aile adı olur. İki durumu da desteklemek
 * için `fontFamily` olarak ÖNCE gömülü adı kullanmıyoruz — tek kaynak
 * `styles()` sarmalayıcısı. Ayrıntı: `theme.type.*` zaten bu aile adlarını taşır
 * ve gömülü fontlar da bu adla (dosya adı = aile adı) yüklenecek şekilde
 * assets/fonts altına kopyalanır. Böylece iki yol da aynı adı görür.
 */
import { useFonts } from 'expo-font';
import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from '@expo-google-fonts/manrope';

export const FONT_FAMILIES = {
  regular: 'Manrope_400Regular',
  medium: 'Manrope_500Medium',
  semibold: 'Manrope_600SemiBold',
  bold: 'Manrope_700Bold',
  extrabold: 'Manrope_800ExtraBold',
} as const;

/** Simge ailesi — @expo/vector-icons ile aynı ad. */
export const ICON_FAMILY = 'ionicons';

/**
 * Font yükleyici.
 * `onLoaded` verilirse, yükleme bittiğinde bir kez çağrılır (splash kapatma).
 */
export function useAppFonts(): { loaded: boolean; error: Error | null } {
  const [loaded, error] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    // İkon fontu: paket içindeki yerel kopya (node_modules yolu release
    // bundle'da her zaman çözülmez; assets kopyası güvenli).
    ionicons: require('../assets/fonts/ionicons.ttf'),
  });
  return { loaded, error: error ?? null };
}
