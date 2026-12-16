/**
 * Yankı — merkez küre (marka imzası)
 * Dinleme/konuşma/düşünme durumlarına göre nefes alır.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

export type OrbState = 'idle' | 'starting' | 'listening' | 'thinking' | 'speaking';

export function Orb({
  state = 'idle',
  size = 168,
  onPress,
  accessibilityLabel,
}: {
  state?: OrbState;
  size?: number;
  onPress?: () => void;
  accessibilityLabel?: string;
}) {
  const breathe = useRef(new Animated.Value(0)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const ring3 = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  const active = state !== 'idle';
  const tone = state === 'speaking' ? theme.gradients.amber : theme.gradients.teal;
  const icon = state === 'speaking' ? 'volume-high' : state === 'thinking' ? 'sparkles' : state === 'starting' ? 'hourglass-outline' : state === 'listening' ? 'mic' : 'mic-outline';

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 2600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);

  useEffect(() => {
    if (!active) {
      ring1.setValue(0);
      ring2.setValue(0);
      ring3.setValue(0);
      return;
    }
    const mk = (val: Animated.Value, delay: number) =>
      Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, { toValue: 1, duration: state === 'thinking' ? 2200 : 1900, easing: Easing.out(Easing.quad), useNativeDriver: true }),
          Animated.timing(val, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );
    const a1 = mk(ring1, 0);
    const a2 = mk(ring2, 380);
    const a3 = mk(ring3, 760);
    a1.start(); a2.start(); a3.start();
    return () => { a1.stop(); a2.stop(); a3.stop(); };
  }, [active, state, ring1, ring2, ring3]);

  useEffect(() => {
    if (state === 'thinking') {
      const loop = Animated.loop(
        Animated.timing(spin, { toValue: 1, duration: 5000, easing: Easing.linear, useNativeDriver: true })
      );
      loop.start();
      return () => { loop.stop(); spin.setValue(0); };
    }
  }, [state, spin]);

  const core = Math.round(size * 0.52);
  const ringSize = size;
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.035] });

  const ringStyle = (v: Animated.Value, extraScale: number) => ({
    position: 'absolute' as const,
    width: ringSize,
    height: ringSize,
    borderRadius: ringSize / 2,
    borderWidth: 1.2,
    borderColor: state === 'speaking' ? theme.colors.accent : theme.colors.primary,
    opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.45 * extraScale, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.62, 1.28] }) }],
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[styles.halo, { width: size, height: size, borderRadius: size / 2, opacity: active ? 0.5 : 0.34, transform: [{ scale }] }]}>
        <LinearGradient colors={[...theme.gradients.hero]} style={StyleSheet.absoluteFill} />
      </Animated.View>

      {active ? (
        <>
          <Animated.View style={ringStyle(ring1, 1)} />
          <Animated.View style={ringStyle(ring2, 0.8)} />
          <Animated.View style={ringStyle(ring3, 0.6)} />
        </>
      ) : null}

      <Animated.View style={{ transform: [{ scale }] }}>
        <Pressable
          onPress={onPress}
          disabled={!onPress}
          accessibilityRole={onPress ? 'button' : 'image'}
          accessibilityLabel={accessibilityLabel}
          style={({ pressed }) => [styles.pressable, pressed && { transform: [{ scale: 0.97 }] }]}
        >
          <LinearGradient
            colors={[...tone]}
            start={{ x: 0.15, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={[
              styles.core,
              { width: core, height: core, borderRadius: core / 2 },
              active ? theme.shadow.glow : theme.shadow.soft,
            ]}
          >
            <View style={[styles.inner, { width: core * 0.82, height: core * 0.82, borderRadius: core }]}>
              <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
                <Ionicons name={icon} size={Math.round(core * 0.34)} color={state === 'idle' ? theme.colors.textOnPrimary : '#03231D'} />
              </Animated.View>
            </View>
          </LinearGradient>
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  halo: {
    position: 'absolute',
    overflow: 'hidden',
    opacity: 0.4,
  },
  pressable: { alignItems: 'center', justifyContent: 'center' },
  core: {
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: theme.colors.primary,
  },
  inner: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.35)',
  },
});
