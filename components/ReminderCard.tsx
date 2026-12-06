import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Reminder } from '../lib/types';
import { formatDueAt, formatRelative } from '../lib/reminders';

type Props = {
  reminder: Reminder;
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
};

export function ReminderCard({ reminder, onToggle, onDelete }: Props) {
  const overdue = !reminder.done && reminder.dueAt <= Date.now();
  const isDone = reminder.done;

  return (
    <View style={[styles.card, isDone && styles.cardDone, overdue && styles.cardOverdue]}>
      <Pressable onPress={() => onToggle(reminder.id, !isDone)} style={styles.check}>
        <View style={[styles.checkbox, isDone && styles.checkboxDone, overdue && styles.checkboxOverdue]}>
          {isDone && <Ionicons name="checkmark" size={14} color="#fff" />}
          {overdue && !isDone && <Ionicons name="alert" size={14} color="#fff" />}
        </View>
      </Pressable>

      <View style={styles.content}>
        <Text style={[styles.text, isDone && styles.textDone]} numberOfLines={2}>
          {reminder.text}
        </Text>
        <View style={styles.metaRow}>
          <View style={[styles.badge, overdue && styles.badgeOverdue, isDone && styles.badgeDone]}>
            <Ionicons
              name={overdue ? 'warning-outline' : isDone ? 'checkmark-circle' : 'time-outline'}
              size={12}
              color={overdue ? '#fff' : isDone ? theme.colors.textDim : theme.colors.primary}
            />
            <Text style={[styles.badgeText, overdue && styles.badgeTextOverdue, isDone && styles.badgeTextDone]}>
              {formatDueAt(reminder.dueAt)}
            </Text>
          </View>
          <Text style={[styles.relative, overdue && styles.relativeOverdue]}>
            {isDone ? 'tamamlandı' : formatRelative(reminder.dueAt)}
          </Text>
        </View>
      </View>

      <Pressable onPress={() => onDelete(reminder.id)} hitSlop={8} style={styles.delete}>
        <Ionicons name="trash-outline" size={16} color={theme.colors.textDim} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginHorizontal: 16,
    marginVertical: 4,
  },
  cardDone: { opacity: 0.6, backgroundColor: theme.colors.backgroundWarm },
  cardOverdue: { borderColor: theme.colors.error, backgroundColor: 'rgba(239,68,68,0.08)' },
  check: { padding: 2 },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: theme.colors.borderLight,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.backgroundWarm,
  },
  checkboxDone: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  checkboxOverdue: { backgroundColor: theme.colors.error, borderColor: theme.colors.error },
  content: { flex: 1, gap: 6 },
  text: { fontSize: 14, fontWeight: '600', color: theme.colors.text, lineHeight: 18 },
  textDone: { textDecorationLine: 'line-through', color: theme.colors.textDim },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(45,212,191,0.2)',
  },
  badgeOverdue: { backgroundColor: theme.colors.error, borderColor: theme.colors.error },
  badgeDone: { backgroundColor: theme.colors.surfaceElevated, borderColor: theme.colors.border },
  badgeText: { fontSize: 11, fontWeight: '700', color: theme.colors.primary },
  badgeTextOverdue: { color: '#fff' },
  badgeTextDone: { color: theme.colors.textDim },
  relative: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '500' },
  relativeOverdue: { color: theme.colors.error, fontWeight: '700' },
  delete: { padding: 6, borderRadius: 8, backgroundColor: theme.colors.backgroundWarm, borderWidth: 1, borderColor: theme.colors.border },
});
