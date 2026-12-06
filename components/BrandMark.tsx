import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';

/**
 * Yankı markası — uygulama simgesiyle aynı motif.
 *
 * Eşmerkezli "yankı halkaları" + merkezde sıcak lamba.
 * Dinleme sırasında halkalar nefes alır (dışa doğru açılır).
 * Simge PNG'si yerine vektörel çizim: her boyutta net, tema rengine uyar.
 */
export function BrandMark({
  size = 36,
  active = false,
  glow = true,
}: {
  size?: number;
  active?: boolean;
  glow?: boolean;
}) {
  const pulse = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) {
      pulse.setValue(0);
      return;
    }
    const loop = Animated.loop(
      Animated.timing(pulse, {
        toValue: 1,
        duration: 2100,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      })
    );
    loop.start();
    return () => loop.stop();
  }, [active, pulse]);

  const ring = size;
  const core = size * 0.34;

  return (
    <View style={[styles.wrap, { width: size, height: size, borderRadius: size * 0.34 }]}>
      <LinearGradient
        colors={['#0F2B26', '#0A1715', '#080D0C']}
        start={{ x: 0.2, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      {/* Dış halka */}
      <View
        style={[
          styles.ring,
          {
            width: ring * 0.86,
            height: ring * 0.86,
            borderRadius: ring,
            borderColor: 'rgba(53,224,191,0.28)',
          },
        ]}
      />
      {/* Orta halka */}
      <View
        style={[
          styles.ring,
          {
            width: ring * 0.62,
            height: ring * 0.62,
            borderRadius: ring,
            borderColor: 'rgba(53,224,191,0.5)',
          },
        ]}
      />
      {/* Nefes alan halka */}
      {active ? (
        <Animated.View
          style={[
            styles.ring,
            {
              width: ring * 0.62,
              height: ring * 0.62,
              borderRadius: ring,
              borderColor: theme.colors.primary,
              opacity: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.7, 0] }),
              transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.6] }) }],
            },
          ]}
        />
      ) : null}
      {/* Merkez: sıcak lamba */}
      <LinearGradient
        colors={[...theme.gradients.teal]}
        style={[
          styles.core,
          { width: core, height: core, borderRadius: core, shadowColor: theme.colors.primary },
          glow && styles.coreGlow,
        ]}
      >
        <View style={[styles.lamp, { width: core * 0.42, height: core * 0.42, borderRadius: core }]} />
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.2)',
  },
  ring: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth * 2,
  },
  core: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  coreGlow: {
    shadowOpacity: 0.55,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 6,
  },
  lamp: {
    backgroundColor: '#FFF1D8',
    opacity: 0.95,
  },
});
