import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { NotificationItem } from '../lib/types';
import { getAppMeta } from '../lib/notifications';
import { Card } from './ui/kit';

export function NotificationCard({
  item,
  onRead,
  onAskYanki,
}: {
  item: NotificationItem;
  onRead: (id: string) => void;
  onAskYanki: (item: NotificationItem) => void;
}) {
  const meta = getAppMeta(item.app);
  const time = new Date(item.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const unread = !item.read;

  return (
    <Card style={[styles.card, unread && styles.unread, item.important && styles.important]}>
      <View style={[styles.appIcon, { backgroundColor: meta.color }]}>
        <Ionicons name={meta.icon as any} size={15} color="#fff" />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.top}>
          <Text style={styles.app}>{item.app}</Text>
          <Text style={styles.time}>{time}</Text>
          {unread ? <View style={styles.dot} /> : null}
        </View>
        <Text style={[styles.title, unread && { color: theme.colors.text }]} numberOfLines={1}>{item.title}</Text>
        <Text style={styles.text} numberOfLines={2}>{item.text}</Text>
        <View style={styles.actions}>
          <Pressable onPress={() => onAskYanki(item)} style={styles.ask} accessibilityLabel="Yankıya sor">
            <Ionicons name="sparkles" size={10} color={theme.colors.primary} />
            <Text style={styles.askText}>Yankı’ya sor</Text>
          </Pressable>
          {unread ? (
            <Pressable onPress={() => onRead(item.id)} style={styles.read} accessibilityLabel="Okundu">
              <Text style={styles.readText}>okundu</Text>
            </Pressable>
          ) : null}
          {item.important ? (
            <View style={styles.imp}>
              <Text style={styles.impText}>önemli</Text>
            </View>
          ) : null}
        </View>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 10, padding: 12 },
  unread: { borderColor: 'rgba(53,224,191,0.32)', backgroundColor: 'rgba(53,224,191,0.045)' },
  important: { borderColor: 'rgba(240,180,120,0.35)' },
  appIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  app: { ...theme.type.overline, fontSize: 9, color: theme.colors.textDim },
  time: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim, marginLeft: 'auto' },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.primary },
  title: { ...theme.type.label, fontSize: 12.5, color: theme.colors.textWarm },
  text: { ...theme.type.bodySm, fontSize: 12, color: theme.colors.textMuted, lineHeight: 17 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3, flexWrap: 'wrap' },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  askText: { fontSize: 9.5, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  read: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  readText: { fontSize: 9.5, fontFamily: theme.fonts.semibold, color: theme.colors.textDim },
  imp: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(240,180,120,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(240,180,120,0.3)',
  },
  impText: { fontSize: 8.5, fontFamily: theme.fonts.bold, color: theme.colors.accent },
});
