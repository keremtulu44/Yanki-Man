/**
 * Yankı - Faz 2: Sohbet Geçmişi (SQLite) + Hatırlatıcılar
 * - Geçmiş internetsiz görünür, arama, kalıcı
 * - Hatırlatıcılar: doğal dil TR ("yarın 14:30", "10 dk sonra") + bildirim
 */
import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  Pressable,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MicButton } from '../components/MicButton';
import { Waveform } from '../components/Waveform';
import { ChatBubble } from '../components/ChatBubble';
import { YankiHeader } from '../components/YankiHeader';
import { ReminderCard } from '../components/ReminderCard';
import { ReminderInput } from '../components/ReminderInput';
import { SearchBar } from '../components/SearchBar';
import { theme } from '../lib/theme';
import { chatWithYanki, getApiConfig, ChatMessage } from '../lib/apiwrapper';
import { startListening, stopListening, isSpeechAvailable } from '../lib/speech';
import { speak, stopSpeaking, addTTSListener } from '../lib/tts';
import { Message, AppMode, Reminder, ActiveTab } from '../lib/types';
import {
  saveChatMessage,
  getChatHistory,
  clearHistory,
  getChatCount,
  searchChatHistory,
  getReminders,
  deleteReminder,
  clearDoneReminders,
} from '../lib/storage';
import {
  isReminderIntent,
  createReminderFromNaturalLanguage,
  createReminder,
  markReminderDone,
  deleteReminderWithNotification,
  checkOverdueAndNotify,
  formatDueAt,
} from '../lib/reminders';

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [filteredMessages, setFilteredMessages] = useState<Message[] | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AppMode>('idle');
  const [partialText, setPartialText] = useState('');
  const [selectedModel, setSelectedModel] = useState<'fast' | 'fleet' | 'deep' | 'web'>('fast');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('chat');
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [chatCount, setChatCount] = useState(0);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const flatRef = useRef<FlatList>(null);

  const cfg = getApiConfig();

  // --- Yükle: geçmiş + hatırlatıcılar ---
  const loadHistory = useCallback(async () => {
    try {
      const history = await getChatHistory(200);
      if (history.length > 0) {
        const mapped: Message[] = history.map((r) => ({
          id: r.id,
          role: r.role as 'user' | 'assistant',
          content: r.content,
          timestamp: r.createdAt,
          model: r.model || undefined,
        }));
        setMessages(mapped);
      } else {
        setMessages([
          {
            id: 'welcome',
            role: 'assistant',
            content:
              'Selam, ben Yankı 🌙\n\nFaz 2 aktif: sohbetlerin kaydediliyor, hatırlatıcı kurabilirsin.\n\n🎙️ "Yarın 14:30 doktoru hatırlat" de veya yaz.\n\nGeçmiş internetsiz de burada — ara, bul.',
            timestamp: Date.now(),
          },
        ]);
      }
      const cnt = await getChatCount();
      setChatCount(cnt);
    } catch (e) {
      console.warn(e);
    } finally {
      setHistoryLoaded(true);
    }
  }, []);

  const loadReminders = useCallback(async () => {
    try {
      const list = await getReminders('all');
      setReminders(list);
    } catch {}
  }, []);

  useEffect(() => {
    const ok = !!(cfg.url && cfg.key && !cfg.key.includes('buraya-gercek'));
    setApiOk(ok);
    loadHistory();
    loadReminders();

    // Overdue kontrol her 60sn
    const interval = setInterval(async () => {
      const overdue = await checkOverdueAndNotify();
      if (overdue.length > 0) loadReminders();
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Arama
  useEffect(() => {
    if (!searchQuery.trim()) {
      setFilteredMessages(null);
      return;
    }
    const lower = searchQuery.toLowerCase();
    const filtered = messages.filter((m) => m.content.toLowerCase().includes(lower));
    setFilteredMessages(filtered);
  }, [searchQuery, messages]);

  // TTS listener
  useEffect(() => {
    const unsub = addTTSListener((s) => {
      if (s === 'speaking') setMode('speaking');
      else if (s === 'idle' && mode === 'speaking') setMode('idle');
    });
    return () => { unsub(); };
  }, [mode]);

  // --- Mesaj ekle (hem state hem SQLite) ---
  const addMessage = (m: Message) => {
    setMessages((prev) => [...prev, m]);
    setChatCount((c) => c + 1);
    saveChatMessage({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      createdAt: m.timestamp,
    });
    setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
  };

  // --- Hatırlatıcı oluştur (doğal dil) ---
  const handleNaturalReminder = async (inputText: string): Promise<boolean> => {
    const reminder = await createReminderFromNaturalLanguage(inputText);
    if (reminder) {
      await loadReminders();
      // Sohbete de bilgi ekle
      addMessage({
        id: `sys-${Date.now()}`,
        role: 'assistant',
        content: `✅ Hatırlatıcı kuruldu:\n"${reminder.text}"\n⏰ ${formatDueAt(reminder.dueAt)}\n\nBildirim gelecek — kulaklıkta da okuyacağım.`,
        timestamp: Date.now(),
      });
      if (ttsEnabled) {
        setTimeout(() => speak(`${reminder.text} için hatırlatıcı kurdum, ${formatDueAt(reminder.dueAt)}`), 400);
      }
      return true;
    }
    return false;
  };

  // --- Gönder ---
  const handleSend = async (textRaw?: string) => {
    const text = (textRaw ?? input).trim();
    if (!text) return;

    // Hatırlatıcı niyeti mi? Önce dene
    if (isReminderIntent(text)) {
      const created = await handleNaturalReminder(text);
      if (created) {
        setInput('');
        setPartialText('');
        return;
      }
      // anlaşılamadıysa normal sohbete düş
    }

    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text, timestamp: Date.now() };
    addMessage(userMsg);
    setInput('');
    setPartialText('');
    setMode('thinking');

    const history: ChatMessage[] = messages
      .slice(-12)
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));
    history.push({ role: 'user', content: text });

    try {
      if (!apiOk) throw new Error('API ayarı eksik. .env dosyasında URL/KEY kontrol et.');
      const reply = await chatWithYanki(history, {
        model: selectedModel,
        max_tokens: selectedModel === 'deep' ? 2000 : 1000,
      });
      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: reply,
        timestamp: Date.now(),
        model: selectedModel,
      };
      addMessage(assistantMsg);
      setMode('idle');
      if (ttsEnabled) {
        setMode('speaking');
        await speak(reply, { language: /[ğüşöçıİĞÜŞÖÇ]/.test(reply) ? 'tr-TR' : /[a-zA-Z]{3,}/.test(reply) ? 'en-US' : 'tr-TR' });
        setMode('idle');
      }
    } catch (e: any) {
      addMessage({
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `⚠️ ${e?.message || String(e)}\n\n(Geçmişin kayıtta, internetsiz de görebilirsin)`,
        timestamp: Date.now(),
        isError: true,
      });
      setMode('idle');
    }
  };

  // --- Mic ---
  const handleMicPress = async () => {
    if (mode === 'listening') {
      await stopListening();
      setMode('idle');
      if (partialText.trim()) handleSend(partialText);
      return;
    }
    if (mode === 'speaking') {
      await stopSpeaking();
      setMode('idle');
      return;
    }
    const available = await isSpeechAvailable();
    if (!available) {
      Alert.alert('Mikrofon', 'SpeechRecognizer desteklenmiyor. Yazı ile devam et.');
      return;
    }
    setPartialText('');
    setMode('listening');
    try {
      await startListening(
        {
          onStart: () => setMode('listening'),
          onPartial: (t) => setPartialText(t),
          onResult: (t) => {
            setPartialText(t);
            setMode('idle');
            handleSend(t);
          },
          onError: () => setMode('idle'),
          onEnd: () => setMode('idle'),
          onVolume: () => {},
        },
        'tr-TR'
      );
    } catch (e: any) {
      setMode('idle');
      Alert.alert('Dinleme hatası', e?.message || String(e));
    }
  };

  const handleClear = () => {
    if (activeTab === 'chat') {
      Alert.alert('Sohbeti temizle?', `Tüm geçmiş silinecek (${chatCount} mesaj).`, [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await clearHistory();
            setMessages([
              {
                id: `welcome-${Date.now()}`,
                role: 'assistant',
                content: 'Temizlendi. Yeni sohbet başlasın 🌙',
                timestamp: Date.now(),
              },
            ]);
            setChatCount(1);
            setSearchQuery('');
          },
        },
      ]);
    } else {
      Alert.alert('Bitenleri temizle?', 'Tamamlanan hatırlatıcılar silinecek.', [
        { text: 'İptal', style: 'cancel' },
        {
          text: 'Sil',
          style: 'destructive',
          onPress: async () => {
            await clearDoneReminders();
            loadReminders();
          },
        },
      ]);
    }
  };

  const openSettingsAlert = () => {
    Alert.alert(
      'Yankı Ayarları',
      `Tab: ${activeTab}\nModel: ${selectedModel}\nSes: ${ttsEnabled ? 'açık' : 'kapalı'}\nAPI: ${cfg.url ? '✅' : '⚠️'}\nGeçmiş: ${chatCount} mesaj (SQLite)\nHatırlatıcı: ${reminders.filter((r) => !r.done).length} aktif\n\nFaz 2: geçmiş kalıcı + hatırlatıcı + bildirim`,
      [{ text: 'Kapat', style: 'cancel' }]
    );
  };

  const handleToggleReminder = async (id: string, done: boolean) => {
    await markReminderDone(id, done);
    loadReminders();
  };

  const handleDeleteReminder = async (id: string) => {
    Alert.alert('Sil?', 'Hatırlatıcı silinecek.', [
      { text: 'İptal', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: async () => { await deleteReminderWithNotification(id); loadReminders(); } },
    ]);
  };

  const models: Array<{ id: 'fast' | 'fleet' | 'deep' | 'web'; label: string }> = [
    { id: 'fast', label: 'fast' },
    { id: 'fleet', label: 'fleet' },
    { id: 'deep', label: 'deep' },
    { id: 'web', label: 'web' },
  ];

  const pendingReminders = reminders.filter((r) => !r.done);
  const doneReminders = reminders.filter((r) => r.done);

  const displayMessages = filteredMessages ?? messages;

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <YankiHeader onClear={handleClear} onSettings={openSettingsAlert} isConnected={!!apiOk} />

        {/* Tab bar - Faz 2 */}
        <View style={styles.tabBar}>
          <Pressable onPress={() => setActiveTab('chat')} style={[styles.tab, activeTab === 'chat' && styles.tabActive]}>
            <Ionicons name="chatbubble-outline" size={14} color={activeTab === 'chat' ? theme.colors.textOnPrimary : theme.colors.textMuted} />
            <Text style={[styles.tabText, activeTab === 'chat' && styles.tabTextActive]}>Sohbet</Text>
            {chatCount > 1 && (
              <View style={styles.countBadge}>
                <Text style={styles.countText}>{chatCount}</Text>
              </View>
            )}
          </Pressable>
          <Pressable onPress={() => setActiveTab('reminders')} style={[styles.tab, activeTab === 'reminders' && styles.tabActive]}>
            <Ionicons name="alarm-outline" size={14} color={activeTab === 'reminders' ? theme.colors.textOnPrimary : theme.colors.textMuted} />
            <Text style={[styles.tabText, activeTab === 'reminders' && styles.tabTextActive]}>Hatırlatıcılar</Text>
            {pendingReminders.length > 0 && (
              <View style={[styles.countBadge, styles.countBadgeActive]}>
                <Text style={[styles.countText, styles.countTextActive]}>{pendingReminders.length}</Text>
              </View>
            )}
          </Pressable>
        </View>

        {/* Model bar */}
        <View style={styles.modelBar}>
          {models.map((m) => (
            <Pressable key={m.id} onPress={() => setSelectedModel(m.id)} style={[styles.modelChip, selectedModel === m.id && styles.modelChipActive]}>
              <Text style={[styles.modelChipText, selectedModel === m.id && styles.modelChipTextActive]}>{m.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => setTtsEnabled((v) => !v)} style={[styles.ttsChip, ttsEnabled && styles.ttsChipOn]}>
            <Ionicons name={ttsEnabled ? 'volume-high' : 'volume-mute'} size={12} color={ttsEnabled ? theme.colors.textOnPrimary : theme.colors.textMuted} />
            <Text style={[styles.modelChipText, ttsEnabled && styles.modelChipTextActive]}>{ttsEnabled ? 'ses açık' : 'sessiz'}</Text>
          </Pressable>
        </View>

        {!apiOk && (
          <View style={styles.warn}>
            <Ionicons name="warning-outline" size={14} color="#92400E" />
            <Text style={styles.warnText}>.env eksik ama geçmişin burada — internetsiz görebilirsin.</Text>
          </View>
        )}

        {activeTab === 'chat' ? (
          <>
            <SearchBar value={searchQuery} onChange={setSearchQuery} />
            {!historyLoaded ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={theme.colors.primary} />
                <Text style={styles.loadingText}>Geçmiş yükleniyor...</Text>
              </View>
            ) : (
              <FlatList
                ref={flatRef}
                data={displayMessages}
                keyExtractor={(i) => i.id}
                renderItem={({ item }) => <ChatBubble message={item} onSpeak={(t) => speak(t)} />}
                contentContainerStyle={styles.listContent}
                style={styles.list}
                onContentSizeChange={() => flatRef.current?.scrollToEnd({ animated: false })}
                ListEmptyComponent={
                  <View style={styles.emptyWrap}>
                    <Ionicons name="chatbubbles-outline" size={28} color={theme.colors.textDim} />
                    <Text style={styles.emptyText}>Henüz mesaj yok</Text>
                  </View>
                }
                ListFooterComponent={
                  mode === 'thinking' ? (
                    <View style={styles.thinkingRow}>
                      <ActivityIndicator size="small" color={theme.colors.primary} />
                      <Text style={styles.thinkingText}>Yankı düşünüyor…</Text>
                    </View>
                  ) : searchQuery ? (
                    <Text style={styles.searchInfo}>
                      {displayMessages.length} sonuç • "{searchQuery}"
                    </Text>
                  ) : null
                }
              />
            )}

            {mode === 'listening' && (
              <View style={styles.previewBar}>
                <View style={styles.previewDot} />
                <Text style={styles.previewLabel}>Dinliyorum</Text>
                <Text style={styles.previewText} numberOfLines={1}>{partialText || 'Konuş...'}</Text>
              </View>
            )}
            {mode === 'speaking' && (
              <View style={styles.previewBar}>
                <Ionicons name="volume-high" size={14} color="#F59E0B" />
                <Text style={[styles.previewLabel, { color: '#F59E0B' }]}>Okuyorum</Text>
                <Pressable onPress={() => stopSpeaking()} style={styles.stopBtn}>
                  <Text style={styles.stopText}>durdur</Text>
                </Pressable>
              </View>
            )}

            <View style={styles.waveWrap}>
              <Waveform active={mode === 'listening' || mode === 'speaking'} color={mode === 'speaking' ? '#F59E0B' : theme.colors.primary} />
              <Text style={styles.hint}>
                {mode === 'listening' ? 'Dinleniyor' : mode === 'speaking' ? 'Sesle okunuyor' : mode === 'thinking' ? 'Yanıt hazırlanıyor' : 'Dokun ve konuş · hatırlat için "yarın 09:00"'}
              </Text>
            </View>

            <View style={styles.micArea}>
              <MicButton state={mode} onPress={handleMicPress} />
              <Text style={styles.micLabel}>
                {mode === 'listening' ? 'Dinliyorum · tekrar dokun → gönder' : mode === 'thinking' ? 'Düşünüyorum…' : mode === 'speaking' ? 'Okuyorum · dokun → durdur' : 'Mikrofona dokun'}
              </Text>
            </View>

            <View style={styles.inputBar}>
              <View style={styles.inputWrap}>
                <TextInput
                  value={input}
                  onChangeText={setInput}
                  placeholder='Yaz ya da "yarın 09:00 ara"'
                  placeholderTextColor={theme.colors.textDim}
                  style={styles.input}
                  multiline
                  maxLength={2000}
                  returnKeyType="send"
                  onSubmitEditing={() => handleSend()}
                  blurOnSubmit={false}
                />
                {input.length > 0 && (
                  <Pressable onPress={() => setInput('')} style={styles.clearInput}>
                    <Ionicons name="close-circle" size={18} color={theme.colors.textDim} />
                  </Pressable>
                )}
              </View>
              <Pressable onPress={() => handleSend()} disabled={!input.trim() || mode === 'thinking'} style={[styles.sendBtn, (!input.trim() || mode === 'thinking') && styles.sendBtnDisabled]}>
                {mode === 'thinking' ? <ActivityIndicator size="small" color="#fff" /> : <Ionicons name="send" size={18} color={!input.trim() ? theme.colors.textDim : theme.colors.textOnPrimary} />}
              </Pressable>
            </View>
          </>
        ) : (
          /* REMINDERS TAB */
          <FlatList
            data={[...pendingReminders, ...doneReminders]}
            keyExtractor={(r) => r.id}
            ListHeaderComponent={
              <>
                <ReminderInput onCreate={createReminder} onNaturalCreate={handleNaturalReminder} />
                {pendingReminders.length === 0 && doneReminders.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <Ionicons name="alarm-outline" size={28} color={theme.colors.textDim} />
                    <Text style={styles.emptyText}>Henüz hatırlatıcı yok</Text>
                    <Text style={styles.emptySub}>Örn: "10 dakika sonra su iç" veya "yarın 14:30 toplantı"</Text>
                  </View>
                ) : (
                  <View style={styles.reminderHeader}>
                    <Text style={styles.reminderHeaderText}>
                      {pendingReminders.length} aktif · {doneReminders.length} tamamlandı
                    </Text>
                  </View>
                )}
              </>
            }
            renderItem={({ item }) => <ReminderCard reminder={item} onToggle={handleToggleReminder} onDelete={handleDeleteReminder} />}
            contentContainerStyle={{ paddingBottom: 24, paddingTop: 4 }}
            style={{ flex: 1 }}
          />
        )}

        <Text style={styles.footerHint}>Faz 2 · Geçmiş kalıcı · Hatırlatıcı bildirimli · İnternetsiz geçmiş görünür</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  tabBar: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border, backgroundColor: theme.colors.backgroundWarm },
  tab: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderRadius: 10, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  tabActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  tabText: { fontSize: 12, fontWeight: '700', color: theme.colors.textMuted },
  tabTextActive: { color: theme.colors.textOnPrimary },
  countBadge: { minWidth: 18, height: 18, borderRadius: 9, backgroundColor: theme.colors.backgroundWarm, borderWidth: 1, borderColor: theme.colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  countBadgeActive: { backgroundColor: theme.colors.textOnPrimary, borderColor: theme.colors.textOnPrimary },
  countText: { fontSize: 10, fontWeight: '800', color: theme.colors.textMuted },
  countTextActive: { color: theme.colors.primary },
  modelBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  modelChip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  modelChipActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  modelChipText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: theme.colors.textMuted, textTransform: 'uppercase' },
  modelChipTextActive: { color: theme.colors.textOnPrimary },
  ttsChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, marginLeft: 'auto' },
  ttsChipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  warn: { flexDirection: 'row', gap: 8, margin: 12, padding: 10, borderRadius: 10, backgroundColor: '#FEF3C7', borderWidth: 1, borderColor: '#F59E0B', alignItems: 'center' },
  warnText: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 16 },
  loadingWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 32 },
  loadingText: { fontSize: 13, color: theme.colors.textMuted },
  list: { flex: 1 },
  listContent: { paddingVertical: 12, paddingBottom: 8 },
  emptyWrap: { alignItems: 'center', gap: 8, padding: 32 },
  emptyText: { fontSize: 14, fontWeight: '600', color: theme.colors.textMuted },
  emptySub: { fontSize: 12, color: theme.colors.textDim, textAlign: 'center' },
  thinkingRow: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  thinkingText: { fontSize: 12, color: theme.colors.textMuted, fontStyle: 'italic' },
  searchInfo: { textAlign: 'center', fontSize: 11, color: theme.colors.textDim, paddingVertical: 8 },
  previewBar: { flexDirection: 'row', alignItems: 'center', gap: 8, marginHorizontal: 16, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 10, backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  previewDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.primary },
  previewLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  previewText: { flex: 1, fontSize: 13, color: theme.colors.text, fontStyle: 'italic' },
  stopBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceElevated, borderWidth: 1, borderColor: theme.colors.border },
  stopText: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  waveWrap: { alignItems: 'center', paddingTop: 8 },
  hint: { fontSize: 11, color: theme.colors.textDim, letterSpacing: 0.4, marginTop: 4, textAlign: 'center', paddingHorizontal: 16 },
  micArea: { alignItems: 'center', paddingTop: 4, paddingBottom: 8 },
  micLabel: { fontSize: 12, color: theme.colors.textMuted, marginTop: -8, marginBottom: 4 },
  inputBar: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingHorizontal: 16, paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.colors.border, backgroundColor: theme.colors.backgroundWarm },
  inputWrap: { flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border, borderRadius: 14, paddingHorizontal: 12, minHeight: 44 },
  input: { flex: 1, fontSize: 15, color: theme.colors.text, paddingVertical: 10, maxHeight: 100 },
  clearInput: { padding: 4, marginLeft: 6 },
  sendBtn: { width: 44, height: 44, borderRadius: 12, backgroundColor: theme.colors.primary, alignItems: 'center', justifyContent: 'center' },
  sendBtnDisabled: { backgroundColor: theme.colors.surfaceElevated, borderWidth: 1, borderColor: theme.colors.border },
  reminderHeader: { paddingHorizontal: 16, paddingVertical: 8 },
  reminderHeaderText: { fontSize: 11, fontWeight: '700', color: theme.colors.textDim, letterSpacing: 0.5, textTransform: 'uppercase' },
  footerHint: { textAlign: 'center', fontSize: 10, color: theme.colors.textDim, paddingVertical: 6, letterSpacing: 0.3 },
});
