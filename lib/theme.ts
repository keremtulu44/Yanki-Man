/**
 * Yankı - Gece Radyosu Tema
 * Sıcak antrasit + firuze vurgu
 */

export const theme = {
  colors: {
    // Zeminler - sıcak koyu antrasit (soğuk siyah değil)
    background: '#141413',
    backgroundWarm: '#1A1A18',
    surface: '#1E1E1C',
    surfaceHover: '#252520',
    surfaceElevated: '#2A2A28',
    border: '#2E2E2C',
    borderLight: '#3A3A38',

    // Vurgu - turkuaz / firuze
    primary: '#2DD4BF',
    primaryDark: '#14B8A6',
    primaryLight: '#5EEAD4',
    primaryGlow: 'rgba(45, 212, 191, 0.15)',
    primaryGlowStrong: 'rgba(45, 212, 191, 0.35)',

    // Metin - sıcak beyaz
    text: '#F5F3ED',
    textWarm: '#E8E0D6',
    textMuted: '#9A9590',
    textDim: '#6B6560',
    textOnPrimary: '#0F1E1C',

    // Durum
    success: '#2DD4BF',
    warning: '#F59E0B',
    error: '#EF4444',
    listening: '#2DD4BF',
    speaking: '#F59E0B',
    idle: '#6B6560',
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
    xl: 32,
    xxl: 48,
  },
  radii: {
    sm: 8,
    md: 12,
    lg: 16,
    xl: 20,
    pill: 999,
  },
  fonts: {
    // Expo default + Türkçe karakter destekleyen fontlar
    regular: 'System',
    medium: 'System',
    bold: 'System',
  },
} as const;

export type Theme = typeof theme;
