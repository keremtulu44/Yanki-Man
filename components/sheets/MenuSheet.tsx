import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';

export type MenuTarget = 'memory' | 'inbox' | 'telegram' | 'settings';

export function MenuSheet({
  visible,
  onClose,
  onPick,
  unread,
  memories,
  telegramOk,
  requestsToday,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (t: MenuTarget) => void;
  unread: number;
  memories: number;
  telegramOk: boolean;
  requestsToday: number;
}) {
  const rows: { id: MenuTarget; icon: keyof typeof Ionicons.glyphMap; title: string; meta: string; badge?: number }[] = [
    { id: 'memory', icon: 'bulb', title: 'Hafıza', meta: `${memories} kayıt · özetler`, badge: memories || undefined },
    { id: 'inbox', icon: 'notifications', title: 'Bildirimler', meta: unread > 0 ? `${unread} okunmadı` : 'hepsi okundu', badge: unread || undefined },
    { id: 'telegram', icon: 'paper-plane', title: 'Telegram', meta: telegramOk ? 'bağlı · yanıtlar oraya gider' : 'bağlı değil' },
    { id: 'settings', icon: 'options', title: 'Ayarlar', meta: `bugün ${requestsToday} istek · API, ses, kota` },
  ];

  return (
    <Sheet visible={visible} onClose={onClose} title="Menü" subtitle="Yankı’nın diğer katmanları">
      {rows.map((r) => (
        <Pressable
          key={r.id}
          onPress={() => {
            onClose();
            onPick(r.id);
          }}
          style={({ pressed }) => [styles.row, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={r.title}
        >
          <View style={styles.icon}>
            <Ionicons name={r.icon} size={17} color={theme.colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text style={styles.title}>{r.title}</Text>
            <Text style={styles.meta}>{r.meta}</Text>
          </View>
          {r.badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{r.badge > 99 ? '99+' : r.badge}</Text>
            </View>
          ) : null}
          <Ionicons name="chevron-forward" size={15} color={theme.colors.textDim} />
        </Pressable>
      ))}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.2)',
  },
  title: { ...theme.type.label, fontSize: 13.5, color: theme.colors.text },
  meta: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  badge: {
    minWidth: 20,
    height: 20,
    paddingHorizontal: 6,
    borderRadius: 10,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 9.5, fontFamily: theme.fonts.bold, color: theme.colors.primary },
});
