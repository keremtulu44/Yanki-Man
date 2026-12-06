/**
 * Yankı — Tasarım Sistemi v2 (Gece Radyosu · Premium)
 *
 * Tek kaynak: renk, tipografi, boşluk, gölge, gradyan.
 * Eski anahtarlar korunur (geriye dönük uyum), üzerine yeni katman eklendi.
 */

export const palette = {
  // Zemin: gece siyahı, hafif sıcak
  ink: '#08090A',
  inkSoft: '#0C0F0E',
  inkWarm: '#101514',
  // Yüzeyler — katmanlı: zemin → kart → yükseltilmiş
  shell: '#131817',
  shellHi: '#1A211F',
  shellRaised: '#242C29',
  outline: 'rgba(255,255,255,0.085)',
  outlineStrong: 'rgba(255,255,255,0.15)',
  // Marka
  teal: '#35E0BF',
  tealDeep: '#0FA98F',
  tealSoft: '#8AF4DF',
  tealGlow: 'rgba(53,224,191,0.16)',
  tealGlowStrong: 'rgba(53,224,191,0.34)',
  // Sıcak vurgu (radyо lambası)
  amber: '#F0B478',
  amberDeep: '#D08B45',
  // Metin
  cream: '#F4F6F4',
  creamWarm: '#E7E3D9',
  mute: '#9BA6A1',
  dim: '#6A7470',
  // Durum
  danger: '#F26D6D',
  dangerSoft: 'rgba(242,109,109,0.12)',
  ok: '#35E0BF',
  warn: '#F0B478',
  // Cam / katman
  glass: 'rgba(20,24,23,0.82)',
  scrim: 'rgba(4,5,5,0.72)',
  onTeal: '#04201B',
} as const;

export const gradients = {
  screen: ['#0B1110', '#08090A', '#070908'] as const,
  // Kart yüzeyi: üstten hafif ışık, alta doğru sönüm (cam hissi)
  card: ['rgba(255,255,255,0.070)', 'rgba(255,255,255,0.016)', 'rgba(255,255,255,0.004)'] as const,
  teal: ['#5CF0D2', '#0FA98F'] as const,
  tealSoft: ['rgba(53,224,191,0.20)', 'rgba(53,224,191,0.02)'] as const,
  amber: ['#F9D2A0', '#D08B45'] as const,
  dusk: ['#131C1B', '#0B0F0E'] as const,
  hero: ['rgba(53,224,191,0.19)', 'rgba(53,224,191,0.035)', 'rgba(0,0,0,0)'] as const,
  // Kahraman üst ışığı (ana ekran, karşılama)
  header: ['rgba(53,224,191,0.10)', 'rgba(240,180,120,0.03)', 'rgba(0,0,0,0)'] as const,
  // Seçili yüzey (segment, satır)
  selected: ['rgba(53,224,191,0.14)', 'rgba(53,224,191,0.05)'] as const,
} as const;

export const theme = {
  colors: {
    // geriye dönük
    background: palette.ink,
    backgroundWarm: palette.inkWarm,
    surface: palette.shell,
    surfaceHover: palette.shellHi,
    surfaceElevated: palette.shellRaised,
    border: palette.outline,
    borderLight: palette.outlineStrong,
    primary: palette.teal,
    primaryDark: palette.tealDeep,
    primaryLight: palette.tealSoft,
    primaryGlow: palette.tealGlow,
    primaryGlowStrong: palette.tealGlowStrong,
    text: palette.cream,
    textWarm: palette.creamWarm,
    textMuted: palette.mute,
    textDim: palette.dim,
    textOnPrimary: palette.onTeal,
    success: palette.ok,
    warning: palette.warn,
    error: palette.danger,
    listening: palette.teal,
    speaking: palette.amber,
    idle: palette.dim,
    overlay: palette.glass,
    glass: palette.glass,
    // yeni
    accent: palette.amber,
    accentDeep: palette.amberDeep,
    cream: palette.cream,
    dangerSoft: palette.dangerSoft,
    scrim: palette.scrim,
    outlineStrong: palette.outlineStrong,
    tealGlowSoft: 'rgba(53,224,191,0.10)',
    surfaceHi: palette.shellHi,
    surfaceRaised: palette.shellRaised,
    ink: palette.ink,
    inkSoft: palette.inkSoft,
  },
  gradients,
  spacing: { xxs: 2, xs: 4, sm: 8, md: 12, base: 16, lg: 24, xl: 32, xxl: 48 },
  radii: { xs: 8, sm: 10, md: 14, lg: 18, xl: 24, xxl: 32, pill: 999 },
  /**
   * Tipografi ölçeği — Manrope.
   * `lib/fonts.ts` yüklenmezse System'e düşer (fallback aynı satırda tanımlı).
   */
  type: {
    display: { fontSize: 32, lineHeight: 38, fontFamily: 'Manrope_800ExtraBold', letterSpacing: -0.6 },
    h1: { fontSize: 24, lineHeight: 30, fontFamily: 'Manrope_800ExtraBold', letterSpacing: -0.4 },
    h2: { fontSize: 18, lineHeight: 24, fontFamily: 'Manrope_700Bold', letterSpacing: -0.2 },
    h3: { fontSize: 16, lineHeight: 22, fontFamily: 'Manrope_700Bold' },
    body: { fontSize: 15, lineHeight: 23, fontFamily: 'Manrope_400Regular' },
    bodyMedium: { fontSize: 15, lineHeight: 23, fontFamily: 'Manrope_500Medium' },
    bodySm: { fontSize: 13.5, lineHeight: 20.5, fontFamily: 'Manrope_400Regular' },
    label: { fontSize: 12.5, lineHeight: 17, fontFamily: 'Manrope_600SemiBold' },
    overline: { fontSize: 11, lineHeight: 14, fontFamily: 'Manrope_700Bold', letterSpacing: 1.4 },
    caption: { fontSize: 11.5, lineHeight: 16, fontFamily: 'Manrope_500Medium' },
    mono: { fontSize: 12, lineHeight: 16, fontFamily: 'monospace' },
  },
  shadow: {
    soft: {
      shadowColor: '#000000',
      shadowOpacity: 0.35,
      shadowRadius: 18,
      shadowOffset: { width: 0, height: 10 },
      elevation: 8,
    },
    glow: {
      shadowColor: palette.teal,
      shadowOpacity: 0.35,
      shadowRadius: 22,
      shadowOffset: { width: 0, height: 8 },
      elevation: 12,
    },
  },
  fonts: {
    regular: 'Manrope_400Regular',
    medium: 'Manrope_500Medium',
    semibold: 'Manrope_600SemiBold',
    bold: 'Manrope_700Bold',
    extrabold: 'Manrope_800ExtraBold',
  },
  /** Dokunma hedefi minimumu (erişilebilirlik) */
  hit: 44,
} as const;

export type Theme = typeof theme;
