import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Routine } from '../lib/types';
import { Card } from './ui/kit';

const ACTION_LABEL: Record<string, string> = {
  notify: 'bildirim',
  speak: 'sesli',
  summary: 'özet',
  research: 'araştırma',
  telegram: 'telegram',
};

export function RoutineCard({
  routine,
  onToggle,
  onDelete,
  onRun,
}: {
  routine: Routine;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onRun: (id: string) => void;
}) {
  const active = routine.enabled;
  const trigger =
    routine.trigger.type === 'time'
      ? `her gün ${routine.trigger.time}`
      : routine.trigger.type === 'interval'
      ? `${routine.trigger.intervalMinutes} dakikada bir`
      : routine.trigger.event || 'olay';

  return (
    <Card style={[styles.card, !active && { opacity: 0.55 }]}>
      <View style={styles.top}>
        <View style={[styles.icon, !active && { backgroundColor: theme.colors.surface, borderColor: theme.colors.border }]}>
          <Ionicons name={routine.icon as any} size={15} color={active ? theme.colors.accent : theme.colors.textDim} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.name} numberOfLines={1}>{routine.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>
            {trigger} · {routine.actions.map((a) => ACTION_LABEL[a.type] ?? a.type).join(', ')}
          </Text>
        </View>
        <Pressable
          onPress={() => onToggle(routine.id, !active)}
          hitSlop={8}
          accessibilityRole="switch"
          accessibilityState={{ checked: active }}
          accessibilityLabel={`${routine.name} rutini`}
          style={[styles.toggle, active && styles.toggleOn]}
        >
          <View style={[styles.thumb, active && styles.thumbOn]} />
        </Pressable>
      </View>

      <View style={styles.bottomRow}>
        <Text style={styles.next}>
          {routine.nextRun ? `sıradaki ${new Date(routine.nextRun).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : 'planlanmadı'}
          {routine.runCount > 0 ? ` · ${routine.runCount}× tamamlandı` : ''}
          {routine.lastStatus === 'failed' ? ` · başarısız${routine.lastError ? `: ${routine.lastError}` : ''}` : ''}
          {routine.lastStatus === 'partial' ? ` · kısmi sonuç${routine.lastError ? `: ${routine.lastError}` : ''}` : ''}
        </Text>
        <Pressable onPress={() => onRun(routine.id)} style={styles.run} accessibilityLabel="Rutini çalıştır">
          <Ionicons name="play" size={10} color={theme.colors.textOnPrimary} />
          <Text style={styles.runText}>Çalıştır</Text>
        </Pressable>
        <Pressable onPress={() => onDelete(routine.id)} hitSlop={6} style={styles.del} accessibilityLabel="Rutini sil">
          <Ionicons name="trash-outline" size={13} color={theme.colors.textDim} />
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 9, padding: 12 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(240,180,120,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(240,180,120,0.28)',
  },
  name: { ...theme.type.label, fontSize: 13.5, color: theme.colors.text },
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
  bottomRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  next: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim, flex: 1 },
  run: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.25)',
  },
  runText: { fontSize: 9.5, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  del: { padding: 4 },
});
