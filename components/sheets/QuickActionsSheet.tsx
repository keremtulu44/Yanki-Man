import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';

export type QuickAction = 'research' | 'watch' | 'reminder' | 'routine' | 'memory' | 'inbox' | 'telegram';

const ITEMS: { id: QuickAction; icon: keyof typeof Ionicons.glyphMap; title: string; subtitle: string }[] = [
  { id: 'research', icon: 'compass', title: 'Derin araştır', subtitle: 'Web + derin analiz · kaynaklı yanıt' },
  { id: 'watch', icon: 'scan', title: 'Takibe al', subtitle: 'Değişince bildir · dolar, hava, gündem' },
  { id: 'reminder', icon: 'alarm', title: 'Hatırlatıcı kur', subtitle: '"Yarın 09:00 toplantı" gibi' },
  { id: 'routine', icon: 'timer', title: 'Rutin oluştur', subtitle: 'Belirli saatte özet / bildirim' },
  { id: 'memory', icon: 'bulb', title: 'Hafıza', subtitle: 'Yankı’nın seninle ilgili tuttukları' },
  { id: 'inbox', icon: 'notifications', title: 'Bildirimler', subtitle: 'Gelen kutusu + yapay zekâ özeti' },
];

export function QuickActionsSheet({
  visible,
  onClose,
  onPick,
}: {
  visible: boolean;
  onClose: () => void;
  onPick: (action: QuickAction) => void;
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Ne yapmak istersin?" subtitle="Sesli komut da kullanabilirsin">
      <View style={styles.grid}>
        {ITEMS.map((it) => (
          <Pressable
            key={it.id}
            onPress={() => {
              onClose();
              onPick(it.id);
            }}
            style={({ pressed }) => [styles.tile, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={it.title}
          >
            <View style={styles.tileIcon}>
              <Ionicons name={it.icon} size={18} color={theme.colors.primary} />
            </View>
            <Text style={styles.tileTitle}>{it.title}</Text>
            <Text style={styles.tileSub} numberOfLines={2}>{it.subtitle}</Text>
          </Pressable>
        ))}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: {
    width: '48%',
    flexGrow: 1,
    minHeight: 108,
    padding: 12,
    gap: 5,
    borderRadius: theme.radii.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  tileIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
    marginBottom: 2,
  },
  tileTitle: { ...theme.type.label, fontSize: 13, color: theme.colors.text },
  tileSub: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 14 },
});
