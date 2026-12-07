import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';

export type NavKey = 'chat' | 'records' | 'observer' | 'reminders' | 'research' | 'menu';

type Item = {
  key: NavKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
  badge?: number;
  alert?: boolean;
};

export function BottomNav({
  value,
  onChange,
  badges,
}: {
  value: NavKey | 'memory' | 'inbox' | 'telegram';
  onChange: (key: NavKey) => void;
  badges?: Partial<Record<NavKey, { count?: number; alert?: boolean }>>;
}) {
  const insets = useSafeAreaInsets();
  const items: Item[] = [
    { key: 'chat', label: 'Sohbet', icon: 'chatbubble-ellipses-outline', activeIcon: 'chatbubble-ellipses' },
    { key: 'records', label: 'Kayıtlar', icon: 'layers-outline', activeIcon: 'layers' },
    { key: 'observer', label: 'Gözlemci', icon: 'scan-outline', activeIcon: 'scan' },
    { key: 'reminders', label: 'Hatırlat', icon: 'alarm-outline', activeIcon: 'alarm' },
    { key: 'research', label: 'Araştır', icon: 'compass-outline', activeIcon: 'compass' },
    { key: 'menu', label: 'Menü', icon: 'grid-outline', activeIcon: 'grid' },
  ];

  return (
    <View style={[styles.wrap, { paddingBottom: Math.max(insets.bottom, 8) }]}>
      <LinearGradient colors={['rgba(18,22,21,0.98)', 'rgba(10,12,12,0.99)']} style={StyleSheet.absoluteFill} />
      {items.map((item) => {
        const active = item.key === value || (item.key === 'menu' && ['memory', 'inbox', 'telegram'].includes(value));
        const b = badges?.[item.key];
        return (
          <Pressable
            key={item.key}
            onPress={() => onChange(item.key)}
            style={styles.item}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={item.label}
          >
            <View style={styles.iconWrap}>
              {active ? <View style={styles.activeGlow} /> : null}
              <Ionicons
                name={active ? item.activeIcon : item.icon}
                size={21}
                color={active ? theme.colors.primary : theme.colors.textDim}
              />
              {b?.count ? (
                <View style={[styles.badge, b.alert && { backgroundColor: theme.colors.accent }]}>
                  <Text style={[styles.badgeText, b.alert && { color: '#241505' }]}>{b.count > 99 ? '99+' : b.count}</Text>
                </View>
              ) : null}
            </View>
            <Text style={[styles.label, active && styles.labelActive]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    paddingTop: 8,
    paddingHorizontal: 6,
    backgroundColor: '#0C0F0E',
  },
  item: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 2 },
  iconWrap: { width: 46, height: 30, alignItems: 'center', justifyContent: 'center' },
  activeGlow: {
    position: 'absolute',
    width: 44,
    height: 26,
    borderRadius: 13,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.18)',
  },
  label: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim },
  labelActive: { color: theme.colors.primary, fontFamily: theme.fonts.bold },
  badge: {
    position: 'absolute',
    top: -4,
    right: 2,
    minWidth: 16,
    height: 16,
    paddingHorizontal: 4,
    borderRadius: 8,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#0C0F0E',
  },
  badgeText: { fontSize: 8.5, fontFamily: theme.fonts.extrabold, color: theme.colors.textOnPrimary },
});
