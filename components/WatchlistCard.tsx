import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { WatchItem } from '../lib/types';
import { Card } from './ui/kit';

const SOURCE_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  web: 'globe-outline',
  telegram: 'paper-plane-outline',
  notification: 'notifications-outline',
  custom: 'eye-outline',
};

export function WatchlistCard({
  item,
  onToggle,
  onDelete,
  onCheck,
}: {
  item: WatchItem;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onCheck: (id: string) => void;
}) {
  const active = item.enabled;
  const alert = !!(item.lastChange && Date.now() - item.lastChange < 1000 * 60 * 30);
  const last = item.lastCheck ? timeAgo(item.lastCheck) : 'hiç taranmadı';

  return (
    <Card style={[styles.card, !active && styles.off, alert && styles.alert]}>
      <View style={styles.top}>
        <View style={[styles.icon, alert && { backgroundColor: 'rgba(240,180,120,0.14)', borderColor: 'rgba(240,180,120,0.3)' }]}>
          <Ionicons
            name={alert ? 'notifications' : SOURCE_ICON[item.source] ?? 'eye-outline'}
            size={15}
            color={alert ? theme.colors.accent : theme.colors.primary}
          />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={styles.query} numberOfLines={1}>{item.query}</Text>
          <Text style={styles.meta}>
            {intervalLabel(item.intervalMinutes)} · {last} · {item.checkCount} kontrol
            {item.changeCount > 0 ? ` · ${item.changeCount} değişim` : ''}
          </Text>
        </View>
        <Pressable
          onPress={() => onToggle(item.id, !active)}
          hitSlop={8}
          accessibilityRole="switch"
          accessibilityState={{ checked: active }}
          accessibilityLabel={`${item.query} takibi`}
          style={[styles.toggle, active && styles.toggleOn]}
        >
          <View style={[styles.thumb, active && styles.thumbOn]} />
        </Pressable>
      </View>

      {item.lastValue ? (
        <View style={styles.valueBox}>
          <Text style={styles.value} numberOfLines={2}>{item.lastValue.slice(0, 160)}</Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Pressable onPress={() => onCheck(item.id)} style={styles.action} accessibilityLabel="Şimdi kontrol et">
          <Ionicons name="refresh" size={13} color={theme.colors.primary} />
          <Text style={[styles.actionText, { color: theme.colors.primary }]}>Kontrol et</Text>
        </Pressable>
        {alert ? (
          <View style={styles.alertPill}>
            <Ionicons name="trending-up" size={10} color={theme.colors.accent} />
            <Text style={styles.alertPillText}>değişti</Text>
          </View>
        ) : null}
        <Pressable onPress={() => onDelete(item.id)} style={[styles.action, { marginLeft: 'auto' }]} accessibilityLabel="Takibi sil">
          <Ionicons name="trash-outline" size={13} color={theme.colors.textDim} />
        </Pressable>
      </View>
    </Card>
  );
}

function intervalLabel(m: number) {
  if (m < 60) return `${m} dk`;
  if (m === 60) return 'saatlik';
  if (m === 1440) return 'günlük';
  return `${Math.round(m / 60)} saat`;
}

function timeAgo(ts: number) {
  const d = Date.now() - ts;
  const m = Math.floor(d / 60000);
  if (m < 1) return 'az önce';
  if (m < 60) return `${m} dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.floor(h / 24)} gün önce`;
}

const styles = StyleSheet.create({
  card: { gap: 9, padding: 12 },
  off: { opacity: 0.62 },
  alert: { borderColor: 'rgba(240,180,120,0.35)', backgroundColor: 'rgba(240,180,120,0.05)' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  query: { ...theme.type.label, fontSize: 13.5, color: theme.colors.text },
  meta: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim },
  toggle: {
    width: 40,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.surfaceElevated,
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 2,
    justifyContent: 'center',
  },
  toggleOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  thumb: { width: 17, height: 17, borderRadius: 9, backgroundColor: '#fff' },
  thumbOn: { alignSelf: 'flex-end' },
  valueBox: {
    padding: 9,
    borderRadius: theme.radii.sm,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  value: { ...theme.type.bodySm, fontSize: 12, color: theme.colors.textMuted, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, paddingHorizontal: 5 },
  actionText: { ...theme.type.caption, fontSize: 10.5, fontFamily: theme.fonts.semibold },
  alertPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(240,180,120,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(240,180,120,0.3)',
  },
  alertPillText: { fontSize: 9, fontFamily: theme.fonts.bold, color: theme.colors.accent },
});
