import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';

const OPTIONS = [
  {
    id: 'auto',
    title: 'Otomatik',
    subtitle: 'Yerel yönlendirme · önerilen',
    detail: 'Kısa soruda hızlı; hava, kur, fiyat ve haber sorusunda web. “Araştır” da web’e gider; ayrıntılı analiz için derin model. Ek yönetici istek yok.',
    icon: 'sparkles' as const,
  },
  {
    id: 'fast',
    title: 'Hızlı',
    subtitle: '~1 sn · kısa yanıt',
    detail: 'Tek soruya 1-2 cümle. Sohbet ve anlık bilgi için.',
    icon: 'flash' as const,
  },
  {
    id: 'fleet',
    title: 'Dengeli',
    subtitle: '~1-2 sn · genel amaçlı',
    detail: 'Sağlayıcılar arasında otomatik dağıtılır. Uzun sorular ve genel sohbet.',
    icon: 'shuffle' as const,
  },
  {
    id: 'deep',
    title: 'Derin',
    subtitle: '~4-8 sn · analiz',
    detail: 'Araştırma, karşılaştırma, plan. Daha çok token harcar.',
    icon: 'layers' as const,
  },
  {
    id: 'web',
    title: 'Web',
    subtitle: '~2-4 sn · canlı arama',
    detail: 'Exa web araması + özet. Arama kredisi harcar; güncel fiyat/hava/haber için.',
    icon: 'globe' as const,
  },
];

export function ModelSheet({
  visible,
  onClose,
  selected,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  selected: string;
  onSelect: (id: string) => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Yanıt modu" subtitle="Otomatik, yerel kurallarla tek istekte yönlendirir">
      {OPTIONS.map((o) => {
        const active = selected === o.id;
        return (
          <Pressable
            key={o.id}
            onPress={() => {
              onSelect(o.id);
              onClose();
            }}
            style={({ pressed }) => [styles.row, active && styles.rowActive, pressed && { opacity: 0.75 }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
          >
            <View style={[styles.icon, active && styles.iconActive]}>
              <Ionicons name={o.icon} size={17} color={active ? theme.colors.primary : theme.colors.textMuted} />
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <View style={styles.titleRow}>
                <Text style={[styles.title, active && { color: theme.colors.primary }]}>{o.title}</Text>
                <Text style={styles.subtitle}>{o.subtitle}</Text>
              </View>
              <Text style={styles.detail}>{o.detail}</Text>
            </View>
            {active ? <Ionicons name="checkmark-circle" size={19} color={theme.colors.primary} /> : null}
          </Pressable>
        );
      })}
      <View style={styles.note}>
        <Ionicons name="information-circle-outline" size={14} color={theme.colors.textDim} />
        <Text style={styles.noteText}>
          Yönetici model her mesajda çağrılmaz: ekstra istek kotayı yarıya indirir ve 0,6-1,3 sn gecikme ekler.
        </Text>
      </View>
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
  rowActive: { borderColor: 'rgba(53,224,191,0.45)', backgroundColor: 'rgba(53,224,191,0.06)' },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  iconActive: { backgroundColor: theme.colors.primaryGlow, borderColor: 'rgba(53,224,191,0.3)' },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, flexWrap: 'wrap' },
  title: { ...theme.type.h3, fontSize: 15, color: theme.colors.text },
  subtitle: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  detail: { ...theme.type.caption, color: theme.colors.textMuted, lineHeight: 16 },
  note: { flexDirection: 'row', gap: 8, padding: 10, alignItems: 'flex-start' },
  noteText: { ...theme.type.caption, color: theme.colors.textDim, flex: 1, lineHeight: 16 },
});
