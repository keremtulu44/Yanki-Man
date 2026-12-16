import React, { useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../../lib/theme';
import { AppMode, Message } from '../../lib/types';
import { ChatBubble } from '../ChatBubble';
import { Composer } from '../Composer';
import { Orb } from '../Orb';
import { Waveform } from '../Waveform';

const SUGGESTIONS = [
  { icon: 'trending-up' as const, text: 'Borsa gündemi nasıl?' },
  { icon: 'partly-sunny' as const, text: 'Hava durumu nasıl?' },
  { icon: 'cash-outline' as const, text: 'Dolar kuru kaç?' },
  { icon: 'compass' as const, text: 'Yapay zekâ trendlerini araştır' },
];

function greeting(): string {
  const h = new Date().getHours();
  if (h < 6) return 'İyi geceler';
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

export function ChatScreen({
  messages,
  mode,
  partialText,
  inputSource,
  routeLabel,
  loading,
  input,
  setInput,
  onSend,
  onMic,
  onStop,
  onSpeak,
  onExpand,
  onQuickActions,
  onSuggestion,
  queued,
  onClearQueue,
  approvalCard,
}: {
  messages: Message[];
  mode: AppMode;
  partialText: string;
  inputSource?: string;
  routeLabel?: string;
  loading: boolean;
  input: string;
  setInput: (t: string) => void;
  onSend: (text?: string) => void;
  onMic: () => void;
  onStop: () => void;
  onSpeak: (t: string, research?: boolean) => void;
  onExpand: (m: Message) => void;
  onQuickActions: () => void;
  onSuggestion: (text: string) => void;
  /** İş sürerken sıraya alınmış mesajlar — görünür kalmalı */
  queued?: string[];
  onClearQueue?: () => void;
  /** Sohbet içi onay kartı (AI önerisi onay bekliyorsa) */
  approvalCard?: React.ReactNode;
}) {
  const listRef = useRef<FlatList<Message>>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const atBottomRef = useRef(true);

  const display = useMemo(() => {
    if (!query.trim()) return messages;
    const q = query.toLocaleLowerCase('tr-TR');
    return messages.filter((m) => m.content.toLocaleLowerCase('tr-TR').includes(q));
  }, [messages, query]);

  const empty = messages.length === 0;
  const streaming = mode === 'thinking' && messages.some((m) => m.streaming);

  return (
    <View style={styles.root}>
      {!empty ? (
        <View style={styles.searchRow}>
          <Text style={styles.searchMeta}>{messages.length} mesaj</Text>
          {searchOpen ? (
            <View style={styles.searchBox}>
              <Ionicons name="search" size={13} color={theme.colors.textDim} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Geçmişte ara…"
                placeholderTextColor={theme.colors.textDim}
                style={styles.searchInput}
                autoFocus
              />
              <Pressable
                onPress={() => {
                  setQuery('');
                  setSearchOpen(false);
                  Keyboard.dismiss();
                }}
                hitSlop={8}
              >
                <Ionicons name="close" size={14} color={theme.colors.textDim} />
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setSearchOpen(true)} style={styles.searchBtn} accessibilityLabel="Geçmişte ara">
              <Ionicons name="search" size={14} color={theme.colors.textMuted} />
            </Pressable>
          )}
        </View>
      ) : null}

      {empty ? (
        <View style={styles.hero}>
          <LinearGradient
            colors={[...theme.gradients.header]}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
            style={styles.heroGlow}
            pointerEvents="none"
          />
          <View style={styles.heroBadge}>
            <View style={styles.heroBadgeDot} />
            <Text style={styles.heroBadgeText}>{mode === 'starting' ? 'MİKROFON HAZIRLANIYOR' : mode === 'listening' ? 'MİKROFON AÇIK · DİNLİYORUM' : mode === 'thinking' ? 'YANIT HAZIRLANIYOR · MİKROFON KAPALI' : mode === 'speaking' ? 'YANKI KONUŞUYOR · MİKROFON KAPALI' : 'GECE RADYOSU · HAZIR'}</Text>
          </View>
          <Orb state={mode} size={188} onPress={onMic} accessibilityLabel="Dokun ve konuş" />
          <View style={styles.heroText}>
            <Text style={styles.heroGreeting}>{greeting()}</Text>
            <Text style={styles.heroSub}>
              {mode === 'starting'
                ? 'Mikrofonu ve kulaklık girişini hazırlıyorum. Dinlemeye hazır olduğumu doğrulayınca haber vereceğim.'
                : mode === 'listening'
                  ? 'Seni dinliyorum. Konuşmayı bitirince isteğini göndereceğim.'
                  : mode === 'thinking' ? 'İsteğini değerlendiriyorum; mikrofon kapalı, yanıtını hazırlıyorum.'
                  : mode === 'speaking' ? 'Yankı konuşuyor; mikrofon kapalı.'
                  : 'Dokun ve konuş, ya da yaz. Yankı aklındakini adım adım toparlamana yardım etsin.'}
            </Text>
          </View>
          <Waveform active={mode !== 'idle'} height={26} color={mode === 'speaking' ? theme.colors.accent : theme.colors.primary} />
          <View style={styles.suggestions}>
            {SUGGESTIONS.map((s) => (
              <Pressable
                key={s.text}
                onPress={() => onSuggestion(s.text)}
                style={({ pressed }) => [styles.suggestion, pressed && { opacity: 0.65 }]}
                accessibilityRole="button"
              >
                <Ionicons name={s.icon} size={13} color={theme.colors.primary} />
                <Text style={styles.suggestionText}>{s.text}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.heroFoot}>
            Notların, planların ve merak ettiklerin için buradayım
          </Text>
        </View>
      ) : loading ? (
        <View style={styles.loading}>
          <Text style={styles.loadingText}>Sohbet yükleniyor…</Text>
        </View>
      ) : (
        <FlatList
          ref={listRef}
          data={display}
          keyExtractor={(m) => m.id}
          renderItem={({ item }) => <ChatBubble message={item} onSpeak={onSpeak} onExpand={onExpand} />}
          contentContainerStyle={styles.listContent}
          onContentSizeChange={() => {
            // Kullanıcı yukarı kaydırıp okurken metin akışı onu aşağı çekmesin.
            if (atBottomRef.current) listRef.current?.scrollToEnd({ animated: true });
          }}
          onLayout={() => listRef.current?.scrollToEnd({ animated: false })}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            atBottomRef.current = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 120;
          }}
          scrollEventThrottle={120}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <>
              {mode === 'thinking' && !streaming ? (
                <View style={styles.thinkingRow}>
                  <View style={styles.thinkingPill}>
                    <Ionicons name="radio" size={11} color={theme.colors.primary} />
                    <Text style={styles.thinkingText}>{routeLabel ? `${routeLabel}…` : 'Yankı düşünüyor…'}</Text>
                  </View>
                </View>
              ) : null}
              {mode === 'starting' || mode === 'listening' ? (
                <View style={styles.listeningRow} accessibilityLiveRegion="polite">
                  <Ionicons name={mode === 'starting' ? 'hourglass-outline' : 'mic'} size={12} color={theme.colors.primary} />
                  <Text style={styles.listeningText} numberOfLines={2}>
                    {mode === 'starting'
                      ? `Mikrofon hazırlanıyor · ${inputSource || 'giriş kaynağı doğrulanıyor'}`
                      : `${partialText || 'Mikrofon açık · seni dinliyorum'}${inputSource ? ` · ${inputSource}` : ''}`}
                  </Text>
                </View>
              ) : null}
              {query.trim() ? <Text style={styles.resultCount}>{display.length} sonuç</Text> : null}
            </>
          }
          ListEmptyComponent={
            <View style={styles.noResult}>
              <Ionicons name="search-outline" size={22} color={theme.colors.textDim} />
              <Text style={styles.noResultText}>Eşleşen mesaj yok</Text>
            </View>
          }
        />
      )}

      {/* Onay kartı Composer'ın ÜSTÜNDE durur: klavye açıkken de görünür */}
      {approvalCard}

      <Composer
        value={input}
        onChangeText={setInput}
        onSend={() => onSend()}
        onMic={onMic}
        onStop={onStop}
        onQuickActions={onQuickActions}
        mode={mode}
        inputSource={inputSource}
        queued={queued}
        onClearQueue={onClearQueue}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  searchMeta: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  searchBtn: {
    marginLeft: 'auto',
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 34,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, paddingVertical: 0 },
  listContent: { paddingVertical: 10, paddingBottom: 16 },
  hero: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 22, gap: 13, overflow: 'hidden' },
  heroGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 420 },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(53,224,191,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.18)',
    marginBottom: 2,
  },
  heroBadgeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: theme.colors.primary },
  heroBadgeText: { ...theme.type.overline, fontSize: 9.5, letterSpacing: 1.3, color: theme.colors.primary },
  heroText: { alignItems: 'center', gap: 6, marginTop: -6 },
  heroGreeting: { ...theme.type.h1, color: theme.colors.text },
  heroSub: { ...theme.type.bodySm, color: theme.colors.textMuted, textAlign: 'center', maxWidth: 300 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 6 },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  suggestionText: { ...theme.type.label, fontSize: 12, color: theme.colors.textWarm },
  heroFoot: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, textAlign: 'center', marginTop: 2 },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  loadingText: { ...theme.type.bodySm, color: theme.colors.textDim },
  thinkingRow: { paddingHorizontal: 16, paddingVertical: 8 },
  thinkingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  thinkingText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.primary },
  listeningRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginHorizontal: 16,
    marginTop: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.3)',
  },
  listeningText: { ...theme.type.bodySm, color: theme.colors.text, flex: 1, fontStyle: 'italic' },
  resultCount: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, textAlign: 'center', paddingVertical: 8 },
  noResult: { alignItems: 'center', gap: 8, paddingVertical: 40 },
  noResultText: { ...theme.type.bodySm, color: theme.colors.textDim },
});
