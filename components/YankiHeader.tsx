import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

type Props = {
  onClear?: () => void;
  onSettings?: () => void;
  isConnected?: boolean;
};

export function YankiHeader({ onClear, onSettings, isConnected }: Props) {
  return (
    <View style={styles.header}>
      <View style={styles.left}>
        <View style={styles.logo}>
          <View style={styles.logoInner}>
            <Ionicons name="radio" size={18} color={theme.colors.primary} />
          </View>
        </View>
        <View>
          <Text style={styles.title}>YANKI</Text>
          <View style={styles.subtitleRow}>
            <View style={[styles.dot, { backgroundColor: isConnected ? theme.colors.primary : theme.colors.error }]} />
            <Text style={styles.subtitle}>{isConnected ? 'Gece Radyosu · açık' : 'Bağlantı yok'}</Text>
          </View>
        </View>
      </View>

      <View style={styles.right}>
        <Pressable onPress={onClear} style={styles.iconBtn}>
          <Ionicons name="trash-outline" size={18} color={theme.colors.textMuted} />
        </Pressable>
        <Pressable onPress={onSettings} style={styles.iconBtn}>
          <Ionicons name="settings-outline" size={18} color={theme.colors.textMuted} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoInner: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: theme.colors.primaryGlow,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 2.5,
    color: theme.colors.text,
  },
  subtitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  subtitle: { fontSize: 12, color: theme.colors.textMuted, fontWeight: '500' },
  right: { flexDirection: 'row', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
