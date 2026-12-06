/**
 * Yankı — yazı tipi yükleme
 * Manrope (SIL OFL) — premium, nötr, ekranda ve kulaklıkta sakin.
 * Yüklenemezse tema System'e düşer; uygulama yine açılır.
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

export function useAppFonts(): { loaded: boolean; error: Error | null } {
  const [loaded, error] = useFonts({
    Manrope_400Regular,
    Manrope_500Medium,
    Manrope_600SemiBold,
    Manrope_700Bold,
    Manrope_800ExtraBold,
    // İkon fontu uygulama açılmadan yüklenir. Aksi halde alt menüdeki ve
    // kartlardaki simgeler boş görünüyordu (font geç yükleniyordu).
    // Yerel kopya: node_modules yolu release bundle'da çözülemezse diye yedek.
    ionicons: require('../assets/fonts/ionicons.ttf'),
  });
  return { loaded, error: error ?? null };
}
