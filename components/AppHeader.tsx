import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';
import { BrandMark } from './BrandMark';

export function AppHeader({
  title,
  subtitle,
  onBack,
  online,
  modelLabel,
  onPressModel,
  onPressSettings,
  onPressClear,
  listening,
}: {
  title?: string;
  subtitle?: string;
  onBack?: () => void;
  online: boolean;
  listening?: boolean;
  modelLabel: string;
  onPressModel?: () => void;
  onPressSettings: () => void;
  onPressClear?: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <LinearGradient
        colors={['rgba(53,224,191,0.07)', 'rgba(53,224,191,0.0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.8, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      {onBack ? (
        <Pressable onPress={onBack} hitSlop={10} style={styles.back} accessibilityLabel="Geri">
          <Ionicons name="chevron-back" size={20} color={theme.colors.textWarm} />
        </Pressable>
      ) : (
        <BrandMark size={36} active={!!online || !!listening} />
      )}

      <View style={styles.titleCol}>
        <Text style={styles.title} numberOfLines={1}>
          {title ?? 'YANKI'}
        </Text>
        <View style={styles.subRow}>
          <View style={[styles.dot, { backgroundColor: online ? theme.colors.primary : theme.colors.error }]} />
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle ?? (online ? 'gece radyosu · çevrimiçi' : 'çevrimdışı · yerel mod')}
          </Text>
        </View>
      </View>

      {onPressModel ? (
        <Pressable
          onPress={onPressModel}
          style={({ pressed }) => [styles.modelPill, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={`Model: ${modelLabel}`}
        >
          <Ionicons name="sparkles" size={11} color={theme.colors.primary} />
          <Text style={styles.modelText} numberOfLines={1}>{modelLabel}</Text>
          <Ionicons name="chevron-down" size={11} color={theme.colors.textDim} />
        </Pressable>
      ) : (
        <View style={styles.modelPill} accessibilityLabel={`Model: ${modelLabel}`}>
          <Ionicons name="sparkles" size={11} color={theme.colors.primary} />
          <Text style={styles.modelText} numberOfLines={1}>{modelLabel}</Text>
        </View>
      )}

      {onPressClear ? (
        <Pressable onPress={onPressClear} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Sohbeti temizle">
          <Ionicons name="trash-outline" size={16} color={theme.colors.textMuted} />
        </Pressable>
      ) : null}

      <Pressable onPress={onPressSettings} hitSlop={8} style={styles.iconBtn} accessibilityLabel="Ayarlar">
        <Ionicons name="options-outline" size={17} color={theme.colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  back: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  titleCol: { flex: 1, gap: 2 },
  title: { ...theme.type.label, fontSize: 15, letterSpacing: 2.2, color: theme.colors.text },
  subRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3 },
  subtitle: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textMuted, letterSpacing: 0.2 },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.24)',
    maxWidth: 108,
  },
  modelText: { fontSize: 10.5, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
});
