/**
 * Yankı - Ses Dalga Formu
 * Konuşurken / dinlerken animasyonlu çubuklar
 */
import React, { useEffect, useRef } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import { theme } from '../lib/theme';

type Props = {
  active: boolean;
  color?: string;
  barCount?: number;
  volume?: number; // 0..1, dışarıdan gelen ses şiddeti
};

export function Waveform({ active, color = theme.colors.primary, barCount = 24, volume = 0.5 }: Props) {
  const anims = useRef<Animated.Value[]>([]);

  if (anims.current.length !== barCount) {
    anims.current = Array.from({ length: barCount }, () => new Animated.Value(0.25));
  }

  useEffect(() => {
    if (!active) {
      anims.current.forEach((a) => a.setValue(0.2));
      return;
    }
    const loops: Animated.CompositeAnimation[] = anims.current.map((val, i) => {
      const duration = 320 + (i % 5) * 80 + Math.random() * 180;
      const delay = (i * 40) % 300;
      return Animated.loop(
        Animated.sequence([
          Animated.delay(delay),
          Animated.timing(val, {
            toValue: 0.35 + Math.random() * 0.65 * (0.5 + volume),
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
          Animated.timing(val, {
            toValue: 0.15 + Math.random() * 0.25,
            duration,
            easing: Easing.inOut(Easing.ease),
            useNativeDriver: false,
          }),
        ])
      );
    });
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [active, volume]);

  return (
    <View style={styles.row}>
      {anims.current.map((a, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              backgroundColor: active ? color : theme.colors.border,
              height: a.interpolate({ inputRange: [0, 1], outputRange: [6, 36] }) as any,
              opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }) as any,
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 40,
    paddingHorizontal: 12,
  },
  bar: {
    width: 3,
    borderRadius: 2,
    minHeight: 4,
  },
});
