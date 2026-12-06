import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { theme } from '../lib/theme';

const BAR_COUNT = 23;

export function Waveform({
  active = false,
  color = theme.colors.primary,
  height = 34,
}: {
  active?: boolean;
  color?: string;
  height?: number;
}) {
  const bars = useRef(Array.from({ length: BAR_COUNT }, () => new Animated.Value(0.15))).current;

  useEffect(() => {
    const loops: Animated.CompositeAnimation[] = [];
    if (active) {
      bars.forEach((v, i) => {
        const center = 1 - Math.abs(i - (BAR_COUNT - 1) / 2) / ((BAR_COUNT - 1) / 2);
        const peak = 0.45 + center * 0.55;
        const loop = Animated.loop(
          Animated.sequence([
            Animated.delay(i * 34),
            Animated.timing(v, {
              toValue: peak,
              duration: 360 + (i % 5) * 70,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
            Animated.timing(v, {
              toValue: 0.12 + center * 0.18,
              duration: 420 + (i % 4) * 60,
              easing: Easing.inOut(Easing.sin),
              useNativeDriver: true,
            }),
          ])
        );
        loop.start();
        loops.push(loop);
      });
    } else {
      bars.forEach((v, i) => {
        Animated.timing(v, { toValue: 0.12 + (i % 3) * 0.05, duration: 260, useNativeDriver: true }).start();
      });
    }
    return () => loops.forEach((l) => l.stop());
  }, [active, bars]);

  return (
    <View style={[styles.row, { height }]} pointerEvents="none" accessibilityElementsHidden>
      {bars.map((v, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              backgroundColor: color,
              opacity: 0.35 + (i % 4) * 0.1,
              transform: [{ scaleY: v }],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  bar: { width: 2.6, height: 30, borderRadius: 2 },
});
