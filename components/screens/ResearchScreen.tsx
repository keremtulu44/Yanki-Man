import React from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../../lib/theme';
import { ResearchJob } from '../../lib/types';
import { ResearchCard } from '../ResearchCard';
import { Card, EmptyState, Pill } from '../ui/kit';

const DEMOS = ['2026 yapay zekâ trendleri', 'Enflasyon ve faiz ilişkisi', 'Yeni girişim fikirleri'];

export function ResearchScreen({
  jobs,
  input,
  setInput,
  onResearch,
  onDelete,
  onAskYanki,
  online,
}: {
  jobs: ResearchJob[];
  input: string;
  setInput: (t: string) => void;
  onResearch: (q?: string) => void;
  onDelete: (id: string) => void;
  onAskYanki: (job: ResearchJob) => void;
  online: boolean;
}) {
  return (
    <FlatList
      style={{ flex: 1 }}
      data={jobs}
      keyExtractor={(j) => j.id}
      renderItem={({ item }) => <ResearchCard job={item} onDelete={onDelete} onAskYanki={onAskYanki} />}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      ListHeaderComponent={
        <>
          <Card style={{ gap: 12 }}>
            <View style={styles.titleRow}>
              <View style={styles.icon}>
                <Ionicons name="compass" size={17} color={theme.colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={styles.title}>Derin araştırma</Text>
                <Text style={styles.sub}>Web modeli + derin sentez; kaynakları kontrol et</Text>
              </View>
              <Pill size="sm" tone="teal" label="web → deep" />
            </View>

            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Ne araştırayım? örn. Yapay zekâ 2026"
              placeholderTextColor={theme.colors.textDim}
              style={styles.input}
              multiline
              maxLength={300}
            />

            <Pressable
              onPress={() => onResearch()}
              disabled={!input.trim() || !online}
              style={({ pressed }) => [
                styles.cta,
                (!input.trim() || !online) && { opacity: 0.45 },
                pressed && { opacity: 0.8 },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Araştır"
            >
              <LinearGradient colors={[...theme.gradients.teal]} style={styles.ctaGradient}>
                <Ionicons name="search" size={16} color={theme.colors.textOnPrimary} />
                <Text style={styles.ctaText}>Araştır</Text>
              </LinearGradient>
            </Pressable>

            {!online ? (
              <View style={styles.offline}>
                <Ionicons name="cloud-offline-outline" size={13} color={theme.colors.warning} />
                <Text style={styles.offlineText}>Çevrimdışısın — araştırma için bağlantı gerekli.</Text>
              </View>
            ) : null}

            <View style={styles.hint}>
              <Ionicons name="information-circle-outline" size={12} color={theme.colors.textDim} />
              <Text style={styles.hintText}>
                Her araştırma 2 istek harcar (web + deep). Kısa sorular için sohbette “Otomatik” daha ucuz.
              </Text>
            </View>
          </Card>

          {jobs.length === 0 ? (
            <Card padded={false} style={{ marginTop: 10 }}>
              <EmptyState icon="compass-outline" title="Henüz araştırma yok" body="Bir konu yaz; Yankı web modelinin bulgularını sentezler. Bağlantılar bağımsız doğrulanmaz." />
              <View style={styles.demoRow}>
                {DEMOS.map((d) => (
                  <Pressable key={d} onPress={() => onResearch(d)} style={styles.demo}>
                    <Text style={styles.demoText}>{d}</Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          ) : (
            <View style={styles.listHead}>
              <Text style={styles.listHeadText}>Araştırmalar · {jobs.length}</Text>
              <Text style={styles.listNote}>
                Kartı gizlemek yalnız bu oturumu etkiler; araştırma durmaz ve geçmiş yeniden açıldığında görünür.
              </Text>
            </View>
          )}
        </>
      }
      ListFooterComponent={<View style={{ height: 20 }} />}
    />
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 28, gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  title: { ...theme.type.h3, color: theme.colors.text },
  sub: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  input: {
    ...theme.type.body,
    color: theme.colors.text,
    minHeight: 74,
    textAlignVertical: 'top',
    padding: 12,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cta: { borderRadius: theme.radii.md, overflow: 'hidden' },
  ctaGradient: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 14 },
  ctaText: { ...theme.type.label, fontSize: 14, color: theme.colors.textOnPrimary },
  hint: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  hintText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, flex: 1, lineHeight: 14 },
  offline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    padding: 9,
    borderRadius: theme.radii.sm,
    backgroundColor: 'rgba(240,180,120,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(240,180,120,0.25)',
  },
  offlineText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.warning, flex: 1 },
  demoRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, justifyContent: 'center', paddingHorizontal: 16, paddingBottom: 18 },
  demo: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  demoText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textMuted },
  listHead: { paddingHorizontal: 2, paddingTop: 4, gap: 3 },
  listHeadText: { ...theme.type.overline, fontSize: 10, color: theme.colors.textDim, textTransform: 'uppercase' },
  listNote: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, lineHeight: 14 },
});
