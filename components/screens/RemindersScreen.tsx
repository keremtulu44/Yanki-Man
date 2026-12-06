import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Reminder } from '../../lib/types';
import { ReminderCard } from '../ReminderCard';
import { ReminderInput } from '../ReminderInput';
import { Card, EmptyState, Pill, Segmented } from '../ui/kit';

export function RemindersScreen({
  reminders,
  onToggle,
  onDelete,
  onNaturalCreate,
  onClearDone,
  onOpenSettings,
}: {
  reminders: Reminder[];
  onToggle: (id: string, done: boolean) => void;
  onDelete: (id: string) => void;
  onNaturalCreate: (input: string) => Promise<boolean>;
  onClearDone: () => void;
  onOpenSettings: () => void;
}) {
  const [filter, setFilter] = useState<'pending' | 'done'>('pending');

  const pending = useMemo(() => reminders.filter((r) => !r.done).sort((a, b) => a.dueAt - b.dueAt), [reminders]);
  const done = useMemo(() => reminders.filter((r) => r.done).sort((a, b) => b.dueAt - a.dueAt), [reminders]);
  const overdue = pending.filter((r) => r.dueAt <= Date.now()).length;
  const today = pending.filter((r) => new Date(r.dueAt).toDateString() === new Date().toDateString()).length;

  const data = filter === 'pending' ? pending : done;

  return (
    <FlatList
      style={{ flex: 1 }}
      data={data}
      keyExtractor={(r) => r.id}
      renderItem={({ item }) => <ReminderCard reminder={item} onToggle={onToggle} onDelete={onDelete} />}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <>
          <Card style={styles.summary}>
            <View style={styles.summaryCol}>
              <Text style={styles.summaryValue}>{pending.length}</Text>
              <Text style={styles.summaryLabel}>aktif</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryCol}>
              <Text style={styles.summaryValue}>{today}</Text>
              <Text style={styles.summaryLabel}>bugün</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.summaryCol}>
              <Text style={[styles.summaryValue, overdue > 0 && { color: theme.colors.error }]}>{overdue}</Text>
              <Text style={styles.summaryLabel}>geciken</Text>
            </View>
            <View style={styles.summarySpacer} />
            <Pill
              size="sm"
              tone={overdue > 0 ? 'danger' : 'teal'}
              icon={overdue > 0 ? 'alert-circle-outline' : 'checkmark-circle-outline'}
              label={overdue > 0 ? 'bildirim gitti' : 'zamanında'}
            />
          </Card>

          <ReminderInput onCreate={() => {}} onNaturalCreate={onNaturalCreate} />

          <View style={styles.permNote}>
            <Ionicons name="information-circle-outline" size={13} color={theme.colors.textDim} />
            <Text style={styles.permNoteText}>
              Bildirim izni kapalıysa hatırlatıcı sessiz kalır. Android 14'te "Alarms & reminders"
              izni verilmezse uygulama kapalıyken birkaç dakika gecikebilir.
            </Text>
            <Pressable onPress={onOpenSettings} accessibilityRole="button" accessibilityLabel="İzin ayarları">
              <Text style={styles.permNoteLink}>Düzelt</Text>
            </Pressable>
          </View>

          <View style={styles.filterRow}>
            <Segmented
              options={[
                { id: 'pending', label: 'Aktif', count: pending.length },
                { id: 'done', label: 'Tamamlanan', count: done.length },
              ]}
              value={filter}
              onChange={(v) => setFilter(v as 'pending' | 'done')}
            />
          </View>

          {data.length > 0 ? (
            <View style={styles.toolsRow}>
              <Text style={styles.toolsText}>
                {filter === 'pending' ? 'Yaklaşan hatırlatıcılar' : 'Tamamlananlar'}
              </Text>
              {filter === 'done' && done.length > 0 ? (
                <Text onPress={onClearDone} style={styles.clearLink}>bitenleri temizle</Text>
              ) : null}
            </View>
          ) : null}
        </>
      }
      ListEmptyComponent={
        <Card padded={false} style={{ marginTop: 8 }}>
          <EmptyState
            icon={filter === 'pending' ? 'alarm-outline' : 'checkmark-done-outline'}
            title={filter === 'pending' ? 'Hatırlatıcı yok' : 'Tamamlanan yok'}
            body={
              filter === 'pending'
                ? 'Doğal dille yaz: “yarın 09:00 toplantı” ya da “10 dakika sonra çay”.'
                : 'Yaptıklarını işaretledikçe burada birikir.'
            }
            actionLabel="Bildirim izinleri"
            onAction={onOpenSettings}
          />
        </Card>
      }
      ListFooterComponent={
        <View style={styles.footer}>
          <Ionicons name="information-circle-outline" size={12} color={theme.colors.textDim} />
          <Text style={styles.footerText}>Hatırlatıcılar cihazda zamanlanır; internet gerekmez.</Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 28, gap: 10 },
  summary: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  summaryCol: { alignItems: 'flex-start', gap: 1 },
  summaryValue: { ...theme.type.h2, fontSize: 21, color: theme.colors.text, fontVariant: ['tabular-nums'] },
  summaryLabel: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  divider: { width: 1, height: 26, backgroundColor: theme.colors.border },
  summarySpacer: { flex: 1 },
  permNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderRadius: theme.radii.md,
    backgroundColor: 'rgba(255,255,255,0.025)',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  permNoteText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, flex: 1, lineHeight: 14 },
  permNoteLink: { ...theme.type.label, fontSize: 10.5, color: theme.colors.primary },
  filterRow: { marginTop: 2 },
  toolsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  toolsText: { ...theme.type.overline, fontSize: 10, color: theme.colors.textDim, textTransform: 'uppercase' },
  clearLink: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.primary },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center', paddingVertical: 14 },
  footerText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
});
