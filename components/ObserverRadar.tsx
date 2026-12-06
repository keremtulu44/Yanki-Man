import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

export function ObserverRadar({
  activeCount,
  totalCount,
  alerts,
  isScanning,
}: {
  activeCount: number;
  totalCount: number;
  alerts: number;
  isScanning: boolean;
}) {
  const sweep = useRef(new Animated.Value(0)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const a = Animated.loop(
      Animated.timing(sweep, { toValue: 1, duration: 4200, easing: Easing.linear, useNativeDriver: true })
    );
    a.start();
    const b = Animated.loop(
      Animated.sequence([
        Animated.timing(ring, { toValue: 1, duration: 2400, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    if (isScanning) b.start();
    return () => {
      a.stop();
      b.stop();
    };
  }, [isScanning, sweep, ring]);

  const spin = sweep.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  const ringScale = ring.interpolate({ inputRange: [0, 1], outputRange: [0.55, 1.2] });
  const ringOpacity = ring.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] });

  return (
    <View style={styles.card}>
      <LinearGradient colors={[...theme.gradients.dusk]} style={StyleSheet.absoluteFill} />

      <View style={styles.radar}>
        <View style={[styles.circle, { width: 118, height: 118, borderRadius: 59 }]} />
        <View style={[styles.circle, { width: 86, height: 86, borderRadius: 43 }]} />
        <View style={[styles.circle, { width: 54, height: 54, borderRadius: 27 }]} />
        {isScanning ? (
          <Animated.View
            style={[styles.pulse, { opacity: ringOpacity, transform: [{ scale: ringScale }] }]}
          />
        ) : null}
        <Animated.View style={[styles.sweep, { transform: [{ rotate: spin }] }]}>
          <LinearGradient
            colors={['rgba(53,224,191,0.55)', 'rgba(53,224,191,0)']}
            start={{ x: 0, y: 0.5 }}
            end={{ x: 1, y: 0.5 }}
            style={styles.sweepBar}
          />
        </Animated.View>
        <View style={styles.centerDot}>
          <Ionicons name="eye" size={13} color={theme.colors.textOnPrimary} />
        </View>
        {alerts > 0 ? (
          <View style={styles.alertBadge}>
            <Text style={styles.alertText}>{alerts}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.side}>
        <View style={styles.titleRow}>
          <Text style={styles.title}>Gözlemci</Text>
          <View style={[styles.statePill, isScanning && styles.statePillOn]}>
            <View style={[styles.stateDot, isScanning && { backgroundColor: theme.colors.primary }]} />
            <Text style={[styles.stateText, isScanning && { color: theme.colors.primary }]}>
              {isScanning ? 'tarıyor' : 'beklemede'}
            </Text>
          </View>
        </View>
        <Text style={styles.sub}>Değişimi yakalar, müziği kesip haber verir.</Text>

        <View style={styles.stats}>
          <Stat value={String(activeCount)} label="aktif" />
          <View style={styles.divider} />
          <Stat value={String(totalCount)} label="takip" />
          <View style={styles.divider} />
          <Stat value={String(alerts)} label="uyarı" tone={alerts > 0 ? theme.colors.accent : undefined} />
        </View>
      </View>
    </View>
  );
}

function Stat({ value, label, tone }: { value: string; label: string; tone?: string }) {
  return (
    <View style={styles.stat}>
      <Text style={[styles.statValue, tone ? { color: tone } : null]}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: theme.radii.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
    backgroundColor: theme.colors.surface,
  },
  radar: { width: 118, height: 118, alignItems: 'center', justifyContent: 'center' },
  circle: { position: 'absolute', borderWidth: 1, borderColor: 'rgba(53,224,191,0.16)' },
  pulse: {
    position: 'absolute',
    width: 118,
    height: 118,
    borderRadius: 59,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
  },
  sweep: { position: 'absolute', width: 118, height: 118, alignItems: 'center', justifyContent: 'center' },
  sweepBar: {
    position: 'absolute',
    width: 55,
    height: 2,
    left: 59,
    borderRadius: 1,
  },
  centerDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    ...theme.shadow.glow,
  },
  alertBadge: {
    position: 'absolute',
    top: 0,
    right: 0,
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 11,
    backgroundColor: theme.colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: theme.colors.surface,
  },
  alertText: { fontSize: 10, fontFamily: theme.fonts.extrabold, color: '#2A1904' },
  side: { flex: 1, gap: 5 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { ...theme.type.h3, color: theme.colors.text },
  statePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  statePillOn: { backgroundColor: theme.colors.primaryGlow, borderColor: 'rgba(53,224,191,0.3)' },
  stateDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors.textDim },
  stateText: { fontSize: 9, fontFamily: theme.fonts.bold, color: theme.colors.textDim, letterSpacing: 0.3 },
  sub: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textMuted, lineHeight: 15 },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 4 },
  stat: { alignItems: 'flex-start' },
  statValue: { ...theme.type.h2, fontSize: 18, color: theme.colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim },
  divider: { width: 1, height: 20, backgroundColor: theme.colors.border },
});
