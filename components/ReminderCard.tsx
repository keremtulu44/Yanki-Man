import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Reminder } from '../lib/types';
import { formatDueAt, formatRelative } from '../lib/reminders';
import { Card } from './ui/kit';

export function ReminderCard({
  reminder,
  onToggle,
  onDelete,
}: {
  reminder: Reminder;
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
}) {
  const overdue = !reminder.done && reminder.dueAt <= Date.now();
  const done = reminder.done;

  return (
    <Card style={[styles.card, done && styles.done, overdue && styles.overdue]}>
      <Pressable
        onPress={() => onToggle(reminder.id, !done)}
        hitSlop={8}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`${reminder.text} tamamlandı mı`}
        style={[styles.check, done && styles.checkDone, overdue && styles.checkOverdue]}
      >
        {done ? <Ionicons name="checkmark" size={14} color={theme.colors.textOnPrimary} /> : null}
        {overdue && !done ? <Ionicons name="alert" size={13} color="#2A0B0B" /> : null}
      </Pressable>

      <View style={{ flex: 1, gap: 4 }}>
        <Text style={[styles.text, done && styles.textDone]} numberOfLines={2}>{reminder.text}</Text>
        <View style={styles.metaRow}>
          <View style={[styles.timePill, overdue && styles.timePillOverdue, done && styles.timePillDone]}>
            <Ionicons
              name={overdue ? 'warning-outline' : done ? 'checkmark-circle-outline' : 'time-outline'}
              size={10}
              color={overdue ? theme.colors.error : done ? theme.colors.textDim : theme.colors.primary}
            />
            <Text style={[styles.timeText, overdue && { color: theme.colors.error }, done && { color: theme.colors.textDim }]}>
              {formatDueAt(reminder.dueAt)}
            </Text>
          </View>
          <Text style={[styles.relative, overdue && { color: theme.colors.error }]}>
            {done ? 'tamamlandı' : formatRelative(reminder.dueAt)}
          </Text>
        </View>
      </View>

      <Pressable onPress={() => onDelete(reminder.id)} hitSlop={8} style={styles.del} accessibilityLabel="Hatırlatıcıyı sil">
        <Ionicons name="close" size={15} color={theme.colors.textDim} />
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 12 },
  done: { opacity: 0.56 },
  overdue: { borderColor: 'rgba(242,109,109,0.4)', backgroundColor: 'rgba(242,109,109,0.05)' },
  check: {
    width: 28,
    height: 28,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: theme.colors.outlineStrong,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
  },
  checkDone: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  checkOverdue: { backgroundColor: 'rgba(242,109,109,0.9)', borderColor: theme.colors.error },
  text: { ...theme.type.bodyMedium, fontSize: 14, color: theme.colors.text },
  textDone: { textDecorationLine: 'line-through', color: theme.colors.textDim },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  timePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.2)',
  },
  timePillOverdue: { backgroundColor: 'rgba(242,109,109,0.1)', borderColor: 'rgba(242,109,109,0.3)' },
  timePillDone: { backgroundColor: theme.colors.surface, borderColor: theme.colors.border },
  timeText: { fontSize: 10, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  relative: { ...theme.type.caption, fontSize: 10, color: theme.colors.textMuted },
  del: { padding: 5, borderRadius: 8, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border },
});
