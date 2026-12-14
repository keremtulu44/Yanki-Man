import React, { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../../lib/theme';
import { ObservationLog, Routine, WatchItem, WatchSource } from '../../lib/types';
import { ObserverRadar } from '../ObserverRadar';
import { WatchlistCard } from '../WatchlistCard';
import { RoutineCard } from '../RoutineCard';
import { ObserverLogItem } from '../ObserverLogItem';
import { Card, EmptyState, Pill, SectionTitle } from '../ui/kit';

const QUICK = ['dolar kuru', 'hava durumu Malatya', 'altın fiyatı', 'X gündemi'];

export function ObserverScreen({
  watchlist,
  routines,
  logs,
  alerts,
  stats,
  scanning,
  online,
  observerMinutes,
  createBusy,
  onScanAll,
  onCreateWatch,
  onToggleWatch,
  onDeleteWatch,
  onCheckWatch,
  onOpenRoutineSheet,
  onToggleRoutine,
  onDeleteRoutine,
  onRunRoutine,
  onOpenSettings,
}: {
  watchlist: WatchItem[];
  routines: Routine[];
  logs: ObservationLog[];
  alerts: ObservationLog[];
  stats: { total: number; active: number; alerts: number; lastCheck: number | null };
  scanning: boolean;
  online: boolean;
  observerMinutes: number;
  createBusy?: boolean;
  onScanAll: () => void;
  onCreateWatch: (query: string, source?: WatchSource, minutes?: number) => Promise<void> | void;
  onToggleWatch: (id: string, enabled: boolean) => void;
  onDeleteWatch: (id: string) => void;
  onCheckWatch: (id: string) => void;
  onOpenRoutineSheet: () => void;
  onToggleRoutine: (id: string, enabled: boolean) => void;
  onDeleteRoutine: (id: string) => void;
  onRunRoutine: (id: string) => void;
  onOpenSettings: () => void;
}) {
  const [input, setInput] = useState('');

  const add = async () => {
    const q = input.trim();
    if (!q) return;
    await onCreateWatch(q);
    setInput('');
  };

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <ObserverRadar
        activeCount={stats.active}
        totalCount={stats.total}
        alerts={alerts.length}
        isScanning={scanning || watchlist.some((w) => w.enabled && online)}
      />

      <View style={styles.controlRow}>
        <Pressable
          onPress={onScanAll}
          style={({ pressed }) => [styles.scanBtn, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Şimdi tara"
        >
          {scanning ? (
            <ActivityIndicator size="small" color={theme.colors.textOnPrimary} />
          ) : (
            <Ionicons name="scan" size={15} color={theme.colors.textOnPrimary} />
          )}
          <Text style={styles.scanText}>{scanning ? 'Taranıyor…' : 'Şimdi tara'}</Text>
        </Pressable>
        <Pressable onPress={onOpenSettings} style={styles.autoPill} accessibilityLabel="Tarama aralığını değiştir">
          <Ionicons name="time-outline" size={12} color={theme.colors.textMuted} />
          <Text style={styles.autoText}>otomatik · {observerMinutes} dk</Text>
          <Ionicons name="chevron-forward" size={11} color={theme.colors.textDim} />
        </Pressable>
      </View>

      {/* Yeni takip */}
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Yeni takip" icon="eye-outline" right={<Pill size="sm" tone="ghost" label="web · Exa" />} />
        <View style={styles.addRow}>
          <View style={styles.inputWrap}>
            <Ionicons name="search" size={15} color={theme.colors.textDim} />
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ne takip edeyim? örn. dolar kuru"
              placeholderTextColor={theme.colors.textDim}
              style={styles.input}
              onSubmitEditing={add}
              returnKeyType="done"
              maxLength={120}
            />
          </View>
          <Pressable onPress={add} disabled={!input.trim() || createBusy} style={[styles.addBtn, (!input.trim() || createBusy) && { opacity: 0.4 }]}>
            <Ionicons name="add" size={20} color={theme.colors.textOnPrimary} />
          </Pressable>
        </View>
        <View style={styles.quickRow}>
          {QUICK.map((q) => (
            <Pressable key={q} onPress={() => onCreateWatch(q)} style={styles.quick}>
              <Ionicons name="add" size={11} color={theme.colors.primary} />
              <Text style={styles.quickText}>{q}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {/* Takip listesi */}
      <View style={styles.sectionRow}>
        <SectionTitle title={`Takip listesi · ${watchlist.length}`} icon="scan-outline" />
      </View>
      {watchlist.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="scan-outline"
            title="Henüz takip yok"
            body="Yukarıya yaz ya da sesli “doları takip et” de. Yankı öndeyken özel kulaklık doğrulanırsa sesli uyarı verir; sistem bildirimi korunur. Arka plana geçince tarama durur."
          />
        </Card>
      ) : (
        watchlist.map((item) => (
          <WatchlistCard
            key={item.id}
            item={item}
            onToggle={onToggleWatch}
            onDelete={onDeleteWatch}
            onCheck={onCheckWatch}
          />
        ))
      )}

      {/* Rutinler */}
      <View style={styles.sectionRow}>
        <SectionTitle title={`Rutinler · ${routines.length}`} icon="timer-outline" />
        <Pressable onPress={onOpenRoutineSheet} style={styles.smallBtn} accessibilityRole="button">
          <Ionicons name="add" size={13} color={theme.colors.primary} />
          <Text style={styles.smallBtnText}>Ekle</Text>
        </Pressable>
      </View>
      {routines.length === 0 ? (
        <Card padded={false}>
          <EmptyState icon="timer-outline" title="Rutin yok" body="Belirli saatte özet veya bildirim istiyorsan rutin oluştur." />
        </Card>
      ) : (
        routines.map((r) => (
          <RoutineCard
            key={r.id}
            routine={r}
            onToggle={onToggleRoutine}
            onDelete={onDeleteRoutine}
            onRun={onRunRoutine}
          />
        ))
      )}

      {/* Uyarılar */}
      {alerts.length > 0 ? (
        <>
          <View style={styles.sectionRow}>
            <SectionTitle title={`Uyarılar · ${alerts.length}`} icon="warning-outline" />
            <Pill size="sm" tone="amber" label="değişim" />
          </View>
          {alerts.map((a) => (
            <ObserverLogItem key={a.id} log={a} />
          ))}
        </>
      ) : null}

      {/* Günlük */}
      <View style={styles.sectionRow}>
        <SectionTitle title={`Gözlem günlüğü · ${logs.length}`} icon="time-outline" />
      </View>
      {logs.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon="document-text-outline"
            title="Kayıt yok"
            body="İlk taramayı başlatınca burada her kontrolün özeti görünür."
          />
        </Card>
      ) : (
        logs.map((l) => <ObserverLogItem key={l.id} log={l} />)
      )}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 24, gap: 10 },
  controlRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  scanBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primary,
    minHeight: 42,
  },
  scanText: { ...theme.type.label, fontSize: 12.5, color: theme.colors.textOnPrimary },
  autoPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginLeft: 'auto',
  },
  autoText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textMuted },
  addRow: { flexDirection: 'row', gap: 8 },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  input: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, paddingVertical: 0 },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: theme.radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  quick: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  quickText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textMuted },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
    marginTop: 6,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.25)',
  },
  smallBtnText: { ...theme.type.label, fontSize: 10.5, color: theme.colors.primary },
});
