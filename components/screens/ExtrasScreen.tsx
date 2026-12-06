import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { MemoryRecord, NotificationItem, SummaryRecord } from '../../lib/types';
import { MemoryCard } from '../MemoryCard';
import { NotificationCard } from '../NotificationCard';
import { TelegramSettings } from '../TelegramSettings';
import { Card, EmptyState, Pill, SectionTitle, Segmented } from '../ui/kit';

export type ExtrasSection = 'memory' | 'inbox' | 'telegram';

export function ExtrasScreen({
  section,
  onSection,
  memories,
  summaries,
  notifications,
  unread,
  onDeleteMemory,
  onSummarizeMemory,
  onMarkRead,
  onMarkAllRead,
  onClearAll,
  onAddMock,
  onAskYanki,
  onSummarizeNotifications,
  onTelegramConnected,
}: {
  section: ExtrasSection;
  onSection: (s: ExtrasSection) => void;
  memories: MemoryRecord[];
  summaries: SummaryRecord[];
  notifications: NotificationItem[];
  unread: number;
  onDeleteMemory: (id: string) => void;
  onSummarizeMemory: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onAddMock: () => void;
  onAskYanki: (item: NotificationItem) => void;
  onSummarizeNotifications: () => void;
  onTelegramConnected: () => void;
}) {
  const [query, setQuery] = useState('');
  const filteredMemories = useMemo(() => {
    if (!query.trim()) return memories;
    const q = query.toLocaleLowerCase('tr-TR');
    return memories.filter((m) => m.text.toLocaleLowerCase('tr-TR').includes(q));
  }, [memories, query]);

  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      <Segmented
        options={[
          { id: 'memory', label: 'Hafıza', count: memories.length },
          { id: 'inbox', label: 'Bildirim', count: unread },
          { id: 'telegram', label: 'Telegram' },
        ]}
        value={section}
        onChange={(v) => onSection(v as ExtrasSection)}
      />

      {section === 'memory' ? (
        <>
          <Card style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{memories.length}</Text>
              <Text style={styles.statLabel}>anı</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statValue}>{summaries.length}</Text>
              <Text style={styles.statLabel}>özet</Text>
            </View>
            <View style={{ flex: 1 }} />
            <Pressable onPress={onSummarizeMemory} style={styles.smallBtn}>
              <Ionicons name="sparkles" size={12} color={theme.colors.primary} />
              <Text style={styles.smallBtnText}>Özetle</Text>
            </Pressable>
          </Card>

          <View style={styles.searchBox}>
            <Ionicons name="search" size={14} color={theme.colors.textDim} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Hafızada ara…"
              placeholderTextColor={theme.colors.textDim}
              style={styles.searchInput}
            />
            {query ? (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close" size={13} color={theme.colors.textDim} />
              </Pressable>
            ) : null}
          </View>

          {summaries.length > 0 ? (
            <View style={{ gap: 7 }}>
              <SectionTitle title="Dönem özetleri" icon="book-outline" />
              {summaries.map((s) => (
                <Card key={s.id} style={{ gap: 5 }}>
                  <Text style={styles.summaryDate}>
                    {new Date(s.periodStart).toLocaleDateString('tr-TR')} — {new Date(s.periodEnd).toLocaleDateString('tr-TR')} · {s.messageCount} mesaj
                  </Text>
                  <Text style={styles.summaryText}>{s.summary}</Text>
                </Card>
              ))}
            </View>
          ) : null}

          <SectionTitle title={`Anılar · ${filteredMemories.length}`} icon="bulb-outline" />
          {filteredMemories.length === 0 ? (
            <Card padded={false}>
              <EmptyState
                icon="bulb-outline"
                title={query ? 'Eşleşme yok' : 'Hafıza boş'}
                body={query ? 'Başka bir kelime dene.' : 'Sohbette “adım Kerem, unutma” gibi söyle; Yankı hatırlar.'}
              />
            </Card>
          ) : (
            filteredMemories.map((m) => <MemoryCard key={m.id} memory={m} onDelete={onDeleteMemory} />)
          )}
        </>
      ) : null}

      {section === 'inbox' ? (
        <>
          <Card style={{ gap: 10 }}>
            <View style={styles.inboxHead}>
              <View style={{ flex: 1, gap: 1 }}>
                <Text style={styles.cardTitle}>{unread} okunmadı</Text>
                <Text style={styles.cardSub}>{notifications.length} bildirim · cihazda</Text>
              </View>
              <Pressable onPress={onSummarizeNotifications} style={styles.smallBtn}>
                <Ionicons name="sparkles" size={12} color={theme.colors.primary} />
                <Text style={styles.smallBtnText}>Özetle</Text>
              </Pressable>
            </View>
            <View style={styles.inboxActions}>
              <Pressable onPress={onMarkAllRead} style={styles.ghostBtn}>
                <Ionicons name="checkmark-done" size={13} color={theme.colors.textMuted} />
                <Text style={styles.ghostBtnText}>Hepsi okundu</Text>
              </Pressable>
              <Pressable onPress={onAddMock} style={styles.ghostBtn}>
                <Ionicons name="add" size={13} color={theme.colors.textMuted} />
                <Text style={styles.ghostBtnText}>Demo bildirim</Text>
              </Pressable>
              <Pressable onPress={onClearAll} style={[styles.ghostBtn, { marginLeft: 'auto' }]}>
                <Ionicons name="trash-outline" size={12} color={theme.colors.error} />
              </Pressable>
            </View>
            <View style={styles.notice}>
              <Ionicons name="information-circle-outline" size={12} color={theme.colors.textDim} />
              <Text style={styles.noticeText}>
                Demo veriler gösteriliyor. Gerçek Notification Listener native servis ister; APK’da izin verildikten sonra açılır.
              </Text>
            </View>
          </Card>

          {notifications.length === 0 ? (
            <Card padded={false}>
              <EmptyState icon="notifications-off-outline" title="Bildirim yok" body="Gelen bildirimler burada toplanır ve tek dokunuşla özetlenir." />
            </Card>
          ) : (
            notifications.map((n) => <NotificationCard key={n.id} item={n} onRead={onMarkRead} onAskYanki={onAskYanki} />)
          )}
        </>
      ) : null}

      {section === 'telegram' ? (
        <>
          <TelegramSettings onConnected={onTelegramConnected} />
          <Card style={{ gap: 8 }}>
            <SectionTitle title="Nasıl çalışır?" icon="paper-plane-outline" />
            <Text style={styles.body}>
              Bot token’ı BotFather’dan al, sohbet kimliğini yaz. Yankı yanıtlarını ve hatırlatıcıları Telegram’a da gönderir; oradan
              mesaj yazdığında 15 saniyede bir kontrol edilir.
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              <Pill size="sm" tone="teal" label="giden: yanıt + hatırlatıcı" />
              <Pill size="sm" tone="neutral" label="gelen: polling 15 sn" />
            </View>
          </Card>
        </>
      ) : null}
      <View style={{ height: 16 }} />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 14, paddingBottom: 28, gap: 10 },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  stat: { alignItems: 'flex-start' },
  statValue: { ...theme.type.h2, fontSize: 20, color: theme.colors.text, fontVariant: ['tabular-nums'] },
  statLabel: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim },
  statDivider: { width: 1, height: 24, backgroundColor: theme.colors.border },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.25)',
  },
  smallBtnText: { ...theme.type.label, fontSize: 10.5, color: theme.colors.primary },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 42,
    paddingHorizontal: 12,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, paddingVertical: 0 },
  summaryDate: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim },
  summaryText: { ...theme.type.bodySm, fontSize: 12.5, color: theme.colors.text, lineHeight: 18 },
  inboxHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { ...theme.type.h3, color: theme.colors.text },
  cardSub: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  inboxActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  ghostBtnText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textMuted },
  notice: { flexDirection: 'row', gap: 6, alignItems: 'flex-start' },
  noticeText: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, flex: 1, lineHeight: 14 },
  body: { ...theme.type.bodySm, color: theme.colors.textMuted, lineHeight: 19 },
});
