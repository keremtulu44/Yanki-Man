/**
 * Yankı — sohbet içi onay kartı
 *
 * Kayıtlar ekranındaki onay kartının SOHBET karşılığı. Aynı bilgiyi taşır:
 *   • Hangi kayıt?
 *   • Ne değişecek?
 *   • Hangi sürüm?
 *   • Onayla / Vazgeç
 *
 * Neden ayrı bileşen: sohbette alta yapışık durur (klavye açıkken de
 * görünür) ve sesli akışla aynı `PendingApproval` nesnesini kullanır.
 * Sesli özet metni de burada gösterilir ki kulaklıkla duyan kullanıcı
 * ekranda aynı cümleyi görsün (tutarlılık).
 */
import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { PendingApproval } from '../lib/approval';

export function ChatApprovalCard({
  pending,
  recordTitle,
  changes,
  busy,
  onApprove,
  onCancel,
  voiceLine,
}: {
  pending: PendingApproval;
  recordTitle?: string;
  /** Önceden hesaplanmış diff satırları: {field, before, after} */
  changes?: { field: string; before: string; after: string }[];
  busy?: boolean;
  onApprove: () => void;
  onCancel: () => void;
  /** Sesli özet — kulaklıkla duyulan cümlenin aynısı */
  voiceLine?: string;
}) {
  const kindLabel =
    pending.job.kind === 'record.create'
      ? 'Yeni kayıt'
      : pending.job.kind === 'record.applyUpdate'
      ? 'Kayıt güncelleme'
      : pending.job.kind === 'record.restore'
      ? 'Sürüme geri dönme'
      : pending.job.kind;

  return (
    <View style={styles.wrap}>
      <View style={styles.head}>
        <Ionicons name="shield-checkmark-outline" size={15} color={theme.colors.primary} />
        <Text style={styles.kind}>{kindLabel}</Text>
        {!pending.fresh ? <Text style={styles.stale}>bayat</Text> : null}
      </View>

      <Text style={styles.target} numberOfLines={1}>
        {recordTitle ? `"${recordTitle}"` : pending.summary}
        {pending.expectedVersion != null ? ` · v${pending.expectedVersion}` : ''}
      </Text>

      {changes && changes.length > 0 ? (
        <View style={styles.changes}>
          {changes.map((c) => (
            <View key={c.field} style={styles.changeBlock}>
              <Text style={styles.field}>{c.field}</Text>
              <Text style={styles.before} numberOfLines={2}>
                − {c.before || '—'}
              </Text>
              <Text style={styles.after} numberOfLines={2}>
                + {c.after || '—'}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.summary} numberOfLines={3}>
          {pending.summary}
        </Text>
      )}

      <Text style={styles.note}>
        {pending.fresh
          ? 'Kayıt bu arada değişirse uygulanmaz.'
          : `Onay süresi geçti (${pending.staleReason ?? 'eski'}). Yeniden söyle.`}
      </Text>

      {voiceLine ? (
        <Text style={styles.voice} numberOfLines={2}>
          🔊 {voiceLine}
        </Text>
      ) : null}

      <View style={styles.actions}>
        <Pressable onPress={onCancel} disabled={busy} style={styles.ghost}>
          <Text style={styles.ghostText}>Vazgeç</Text>
        </Pressable>
        <Pressable
          onPress={onApprove}
          disabled={busy || !pending.fresh}
          style={[styles.primary, (busy || !pending.fresh) && styles.disabled]}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Text style={styles.primaryText}>Onayla</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 12,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.primary,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  kind: {
    flex: 1,
    fontSize: 12,
    color: theme.colors.primary,
    fontFamily: 'Manrope_700Bold',
    letterSpacing: 0.3,
  },
  stale: {
    fontSize: 10.5,
    color: theme.colors.error ?? theme.colors.textDim,
    fontFamily: 'Manrope_600SemiBold',
  },
  target: {
    marginTop: 6,
    fontSize: 14,
    color: theme.colors.text,
    fontFamily: 'Manrope_600SemiBold',
  },
  changes: { marginTop: 8, gap: 8 },
  changeBlock: { gap: 1 },
  field: {
    fontSize: 10.5,
    color: theme.colors.textDim,
    fontFamily: 'Manrope_600SemiBold',
    textTransform: 'uppercase',
  },
  before: { fontSize: 12.5, color: theme.colors.textDim, fontFamily: 'Manrope_400Regular' },
  after: { fontSize: 12.5, color: theme.colors.text, fontFamily: 'Manrope_500Medium' },
  summary: { marginTop: 8, fontSize: 12.5, color: theme.colors.text, fontFamily: 'Manrope_400Regular' },
  note: {
    marginTop: 8,
    fontSize: 10.5,
    color: theme.colors.textDim,
    fontFamily: 'Manrope_400Regular',
  },
  voice: {
    marginTop: 6,
    fontSize: 11,
    color: theme.colors.accent,
    fontFamily: 'Manrope_500Medium',
  },
  actions: { flexDirection: 'row', gap: 8, marginTop: 10 },
  ghost: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
  },
  ghostText: { fontSize: 13, color: theme.colors.textDim, fontFamily: 'Manrope_600SemiBold' },
  primary: {
    flex: 1.4,
    paddingVertical: 10,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: 0.45 },
  primaryText: { fontSize: 13, color: '#fff', fontFamily: 'Manrope_700Bold' },
});
