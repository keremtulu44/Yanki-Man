/**
 * Yankı - Mikrofon Butonu
 * Gece Radyosu: eşmerkezli yankı halkaları + turkuaz vurgu
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, View, StyleSheet, Animated, Easing } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

type Props = {
  state: 'idle' | 'listening' | 'thinking' | 'speaking';
  onPress: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
};

export function MicButton({ state, onPress, onLongPress, disabled }: Props) {
  const pulse1 = useRef(new Animated.Value(0)).current;
  const pulse2 = useRef(new Animated.Value(0)).current;
  const pulse3 = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(1)).current;

  const isActive = state === 'listening' || state === 'thinking' || state === 'speaking';

  useEffect(() => {
    if (isActive) {
      const anim = (val: Animated.Value, delay: number) =>
        Animated.loop(
          Animated.sequence([
            Animated.delay(delay),
            Animated.timing(val, {
              toValue: 1,
              duration: 1800,
              easing: Easing.out(Easing.ease),
              useNativeDriver: true,
            }),
            Animated.timing(val, {
              toValue: 0,
              duration: 0,
              useNativeDriver: true,
            }),
          ])
        );
      const a1 = anim(pulse1, 0);
      const a2 = anim(pulse2, 400);
      const a3 = anim(pulse3, 800);
      a1.start(); a2.start(); a3.start();

      Animated.loop(
        Animated.sequence([
          Animated.timing(scale, { toValue: 1.06, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
          Animated.timing(scale, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        ])
      ).start();

      return () => { a1.stop(); a2.stop(); a3.stop(); };
    } else {
      pulse1.setValue(0); pulse2.setValue(0); pulse3.setValue(0);
      scale.setValue(1);
    }
  }, [isActive]);

  const ringStyle = (animVal: Animated.Value, size: number) => ({
    position: 'absolute' as const,
    width: size,
    height: size,
    borderRadius: size / 2,
    borderWidth: 1.5,
    borderColor: theme.colors.primary,
    opacity: animVal.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
    transform: [{ scale: animVal.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1.7] }) }],
  });

  const iconName = state === 'speaking' ? 'volume-high' : state === 'thinking' ? 'hourglass' : state === 'listening' ? 'mic' : 'mic-outline';
  const bgColor = state === 'listening' ? theme.colors.primary : state === 'speaking' ? '#F59E0B' : state === 'thinking' ? theme.colors.surfaceElevated : theme.colors.surfaceElevated;

  return (
    <View style={styles.wrap}>
      {/* Yankı halkaları - sadece aktifken */}
      {isActive && (
        <>
          <Animated.View style={[ringStyle(pulse1, 160)]} />
          <Animated.View style={[ringStyle(pulse2, 160)]} />
          <Animated.View style={[ringStyle(pulse3, 160)]} />
          {/* Dış glow */}
          <View style={[styles.glow, { opacity: 0.18 }]} />
        </>
      )}

      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          onLongPress={onLongPress}
          disabled={disabled}
          style={({ pressed }) => [
            styles.btn,
            { backgroundColor: bgColor, borderColor: state === 'listening' ? theme.colors.primary : theme.colors.borderLight },
            pressed && { opacity: 0.9, transform: [{ scale: 0.97 }] },
            disabled && { opacity: 0.5 },
          ]}
        >
          <View style={[styles.innerRing, { borderColor: state === 'listening' ? theme.colors.primaryDark : 'transparent' }]}>
            <Ionicons
              name={iconName as any}
              size={40}
              color={state === 'listening' ? theme.colors.textOnPrimary : state === 'idle' ? theme.colors.textMuted : theme.colors.text}
            />
          </View>
        </Pressable>
      </Animated.View>

      {/* Alt nokta indikator */}
      <View style={styles.dotsRow}>
        <View style={[styles.dot, { backgroundColor: state === 'listening' ? theme.colors.primary : theme.colors.border }]} />
        <View style={[styles.dot, { backgroundColor: state === 'thinking' ? '#F59E0B' : theme.colors.border }]} />
        <View style={[styles.dot, { backgroundColor: state === 'speaking' ? '#F59E0B' : theme.colors.border }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 200,
    height: 200,
  },
  glow: {
    position: 'absolute',
    width: 200,
    height: 200,
    borderRadius: 100,
    backgroundColor: theme.colors.primary,
  },
  btn: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    shadowColor: theme.colors.primary,
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  innerRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 16,
  },
  dot: { width: 6, height: 6, borderRadius: 3 },
});
