import React from 'react';
import { Pressable, StyleProp, StyleSheet, Text, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../../lib/theme';

type IconName = keyof typeof Ionicons.glyphMap;

/* ---------------------------------------------------------------- Card --- */
export function Card({
  children,
  style,
  gradient = true,
  padded = true,
  glow = false,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  gradient?: boolean;
  padded?: boolean;
  /** Kartın üst kenarında ince marka ışığı */
  glow?: boolean;
}) {
  return (
    <View style={[styles.card, padded && styles.cardPadded, style]}>
      {gradient ? (
        <LinearGradient
          colors={[...theme.gradients.card]}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      {glow ? (
        <LinearGradient
          colors={['rgba(53,224,191,0.16)', 'rgba(53,224,191,0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0 }}
          style={styles.cardGlow}
          pointerEvents="none"
        />
      ) : null}
      {children}
    </View>
  );
}

/* ---------------------------------------------------------------- Pill --- */
type PillTone = 'neutral' | 'teal' | 'amber' | 'ghost' | 'danger';

export function Pill({
  label,
  icon,
  tone = 'neutral',
  active = false,
  onPress,
  size = 'md',
  style,
}: {
  label: string;
  icon?: IconName;
  tone?: PillTone;
  active?: boolean;
  onPress?: () => void;
  size?: 'sm' | 'md';
  style?: StyleProp<ViewStyle>;
}) {
  const tones: Record<PillTone, { bg: string; border: string; fg: string }> = {
    neutral: { bg: theme.colors.surface, border: theme.colors.border, fg: theme.colors.textMuted },
    ghost: { bg: 'transparent', border: theme.colors.border, fg: theme.colors.textMuted },
    teal: { bg: 'rgba(53,224,191,0.12)', border: 'rgba(53,224,191,0.30)', fg: theme.colors.primary },
    amber: { bg: 'rgba(240,180,120,0.12)', border: 'rgba(240,180,120,0.30)', fg: theme.colors.accent },
    danger: { bg: 'rgba(242,109,109,0.12)', border: 'rgba(242,109,109,0.30)', fg: theme.colors.error },
  };
  const t = tones[active ? 'teal' : tone];
  const content = (
    <View
      style={[
        styles.pill,
        size === 'sm' && styles.pillSm,
        { backgroundColor: active ? theme.colors.primary : t.bg, borderColor: active ? theme.colors.primary : t.border },
        style,
      ]}
    >
      {icon ? (
        <Ionicons name={icon} size={size === 'sm' ? 11 : 13} color={active ? theme.colors.textOnPrimary : t.fg} />
      ) : null}
      <Text
        numberOfLines={1}
        style={[
          styles.pillText,
          size === 'sm' && styles.pillTextSm,
          { color: active ? theme.colors.textOnPrimary : t.fg },
        ]}
      >
        {label}
      </Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      {content}
    </Pressable>
  );
}

/* ----------------------------------------------------------- IconButton --- */
export function IconButton({
  name,
  onPress,
  size = 38,
  iconSize,
  tone = 'neutral',
  label,
  disabled,
}: {
  name: IconName;
  onPress?: () => void;
  size?: number;
  iconSize?: number;
  tone?: 'neutral' | 'teal' | 'ghost';
  label: string;
  disabled?: boolean;
}) {
  const color = tone === 'teal' ? theme.colors.primary : tone === 'ghost' ? theme.colors.textMuted : theme.colors.textWarm;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.iconButton,
        { width: size, height: size, borderRadius: size / 3.2 },
        tone === 'ghost' && { backgroundColor: 'transparent', borderColor: 'transparent' },
        tone === 'teal' && { backgroundColor: theme.colors.primaryGlow, borderColor: 'rgba(53,224,191,0.28)' },
        pressed && { opacity: 0.65 },
        disabled && { opacity: 0.4 },
      ]}
    >
      <Ionicons name={name} size={iconSize ?? Math.round(size * 0.47)} color={color} />
    </Pressable>
  );
}

/* --------------------------------------------------------- SectionTitle --- */
export function SectionTitle({
  title,
  icon,
  right,
  style,
}: {
  title: string;
  icon?: IconName;
  right?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View style={[styles.sectionTitleRow, style]}>
      {icon ? <Ionicons name={icon} size={13} color={theme.colors.textDim} /> : null}
      <Text style={styles.sectionTitleText}>{title}</Text>
      {right ? <View style={{ marginLeft: 'auto' }}>{right}</View> : null}
    </View>
  );
}

/* ------------------------------------------------------------ EmptyState --- */
export function EmptyState({
  icon,
  title,
  body,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  title: string;
  body?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} size={24} color={theme.colors.primary} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {body ? <Text style={styles.emptyBody}>{body}</Text> : null}
      {actionLabel && onAction ? (
        <Pressable onPress={onAction} style={styles.emptyAction} accessibilityRole="button">
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
          <Ionicons name="arrow-forward" size={13} color={theme.colors.primary} />
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- Toggle --- */
export function Toggle({
  value,
  onChange,
  label,
  hint,
}: {
  value: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  hint?: string;
}) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={styles.toggleRow}
    >
      {label || hint ? (
        <View style={{ flex: 1, gap: 2 }}>
          {label ? <Text style={styles.toggleLabel}>{label}</Text> : null}
          {hint ? <Text style={styles.toggleHint}>{hint}</Text> : null}
        </View>
      ) : null}
      <View style={[styles.toggleTrack, value && styles.toggleTrackOn]}>
        <View style={[styles.toggleThumb, value && styles.toggleThumbOn]} />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------- Segmented --- */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View style={styles.segmented}>
      {options.map((o) => {
        const active = o.id === value;
        return (
          <Pressable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[styles.segment, active && styles.segmentActive]}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>{o.label}</Text>
            {typeof o.count === 'number' ? (
              <View style={[styles.segmentCount, active && styles.segmentCountActive]}>
                <Text style={[styles.segmentCountText, active && { color: theme.colors.textOnPrimary }]}>{o.count}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/* ----------------------------------------------------------------- Stat --- */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    overflow: 'hidden',
  },
  cardPadded: { padding: 14 },
  cardGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: theme.radii.pill,
    borderWidth: 1,
    minHeight: 32,
  },
  pillSm: { paddingHorizontal: 9, paddingVertical: 5, minHeight: 26 },
  pillText: { ...theme.type.label, fontSize: 12 },
  pillTextSm: { fontSize: 11 },
  iconButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  sectionTitleText: { ...theme.type.overline, color: theme.colors.textDim, textTransform: 'uppercase' },
  empty: { alignItems: 'center', gap: 9, paddingVertical: 44, paddingHorizontal: 32 },
  emptyIcon: {
    width: 54,
    height: 54,
    borderRadius: 18,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyTitle: { ...theme.type.h3, color: theme.colors.text, textAlign: 'center' },
  emptyBody: { ...theme.type.bodySm, color: theme.colors.textMuted, textAlign: 'center', maxWidth: 290 },
  emptyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.28)',
  },
  emptyActionText: { ...theme.type.label, color: theme.colors.primary },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  toggleLabel: { ...theme.type.bodyMedium, color: theme.colors.text },
  toggleHint: { ...theme.type.caption, color: theme.colors.textDim },
  toggleTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 3,
    justifyContent: 'center',
  },
  toggleTrackOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  toggleThumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#FFFFFF' },
  toggleThumbOn: { alignSelf: 'flex-end' },
  segmented: {
    flexDirection: 'row',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.pill,
    padding: 3,
    gap: 2,
  },
  segment: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: theme.radii.pill,
  },
  segmentActive: {
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  segmentText: { ...theme.type.label, color: theme.colors.textMuted },
  segmentTextActive: { color: theme.colors.text },
  segmentCount: {
    minWidth: 18,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 9,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
  },
  segmentCountActive: { backgroundColor: theme.colors.primary },
  segmentCountText: { fontSize: 10, fontFamily: theme.fonts.bold, color: theme.colors.textDim },
  stat: { alignItems: 'flex-start', gap: 1 },
  statValue: { ...theme.type.h2, color: theme.colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { ...theme.type.caption, color: theme.colors.textDim },
});
