import React from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { ResearchJob } from '../lib/types';
import { shortenUrls } from '../lib/text';
import { RichText } from './RichText';
import { Card, Pill } from './ui/kit';

const STATUS: Record<string, { label: string; tone: 'teal' | 'amber' | 'danger' | 'neutral'; icon: keyof typeof Ionicons.glyphMap }> = {
  idle: { label: 'Bekliyor', tone: 'neutral', icon: 'hourglass-outline' },
  searching: { label: 'Web aranıyor', tone: 'teal', icon: 'globe-outline' },
  analyzing: { label: 'Derin analiz', tone: 'amber', icon: 'layers-outline' },
  done: { label: 'Hazır', tone: 'teal', icon: 'checkmark-circle-outline' },
  error: { label: 'Hata', tone: 'danger', icon: 'alert-circle-outline' },
};

export function ResearchCard({
  job,
  onDelete,
  onAskYanki,
}: {
  job: ResearchJob;
  onDelete: (id: string) => void;
  onAskYanki: (job: ResearchJob) => void;
}) {
  const st = STATUS[job.status] ?? STATUS.idle;
  const working = job.status === 'searching' || job.status === 'analyzing';
  const time = new Date(job.createdAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  return (
    <Card style={[styles.card, working && styles.working]}>
      <View style={styles.header}>
        <View style={styles.titleCol}>
          <Text style={styles.query} numberOfLines={2}>{job.query}</Text>
          <View style={styles.metaRow}>
            <Pill size="sm" tone={st.tone} icon={st.icon} label={st.label} />
            <Text style={styles.time}>
              {time}
              {job.durationMs ? ` · ${(job.durationMs / 1000).toFixed(1)} sn` : ''}
            </Text>
          </View>
        </View>
        <Pressable
          onPress={() => onDelete(job.id)}
          hitSlop={8}
          style={styles.del}
          accessibilityRole="button"
          accessibilityLabel="Araştırmayı bu oturumda gizle"
          accessibilityHint="Araştırma devam eder ve verisi korunur; uygulama yeniden açıldığında geçmişte görünür."
        >
          <Ionicons name="eye-off-outline" size={14} color={theme.colors.textDim} />
        </Pressable>
      </View>

      {working ? (
        <View style={styles.progressBox}>
          <View style={styles.barBg}>
            <View style={[styles.barFill, { width: job.status === 'searching' ? '45%' : '82%' }]} />
          </View>
          <View style={styles.progressRow}>
            <ActivityIndicator size="small" color={theme.colors.primary} />
            <Text style={styles.progressText}>
              {job.status === 'searching' ? 'Web modeli · bulgular isteniyor' : 'Deep sentez · yanıt yazılıyor'}
            </Text>
          </View>
        </View>
      ) : null}

      {job.webResults && !working ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>🌐 Web modeli bulguları · bağlantılar doğrulanmadı</Text>
          <Text style={styles.webText} numberOfLines={5}>{shortenUrls(job.webResults)}</Text>
          {job.sources && job.sources.length > 0 ? (
            <View style={styles.sources}>
              {job.sources.slice(0, 4).map((s, i) => (
                <Pressable
                  key={`${s}-${i}`}
                  onPress={() => Linking.openURL(s).catch(() => {})}
                  accessibilityRole="link"
                  accessibilityLabel={`Kaynağı aç: ${s}`}
                >
                  <Text style={styles.source} numberOfLines={1}>• {s.replace(/^https?:\/\//, '')}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {job.result && job.status === 'done' ? (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>✨ Yankı analizi</Text>
          <RichText text={job.result} />
          <Pressable onPress={() => onAskYanki(job)} style={styles.ask} accessibilityLabel="Sohbette sor">
            <Ionicons name="chatbubble-ellipses-outline" size={12} color={theme.colors.primary} />
            <Text style={styles.askText}>Sohbette sor</Text>
          </Pressable>
        </View>
      ) : null}

      {job.status === 'error' ? <Text style={styles.error}>{job.result || 'Araştırma tamamlanamadı.'}</Text> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10, padding: 13 },
  working: { borderColor: 'rgba(53,224,191,0.32)' },
  header: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  titleCol: { flex: 1, gap: 5 },
  query: { ...theme.type.h3, fontSize: 14, color: theme.colors.text, lineHeight: 19 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  time: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim },
  del: { padding: 5, borderRadius: 8, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border },
  progressBox: { gap: 7, padding: 10, borderRadius: theme.radii.sm, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border },
  barBg: { height: 4, borderRadius: 2, backgroundColor: theme.colors.surfaceElevated, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2, backgroundColor: theme.colors.primary },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  progressText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textMuted, flex: 1 },
  section: { gap: 7, paddingTop: 9, borderTopWidth: 1, borderTopColor: theme.colors.border },
  sectionTitle: { ...theme.type.label, fontSize: 11.5, color: theme.colors.textWarm },
  webText: {
    ...theme.type.bodySm,
    fontSize: 11.5,
    color: theme.colors.textMuted,
    lineHeight: 16,
    backgroundColor: theme.colors.background,
    padding: 9,
    borderRadius: theme.radii.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  sources: { gap: 2 },
  source: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.primaryLight },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.24)',
  },
  askText: { fontSize: 10, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  error: { ...theme.type.bodySm, fontSize: 12, color: theme.colors.error, lineHeight: 17 },
});
