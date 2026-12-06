/**
 * Yankı - Faz 1a: Dokun-Konuş
 * Koyu tema Gece Radyosu + turkuaz vurgu
 * Akış: Mic → STT (TR/EN) → ApiWrapper fast → TTS (erkek) + ekranda metin
 */
import React, { useState, useRef, useEffect } from 'react';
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
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { MicButton } from '../components/MicButton';
import { Waveform } from '../components/Waveform';
import { ChatBubble } from '../components/ChatBubble';
import { YankiHeader } from '../components/YankiHeader';
import { theme } from '../lib/theme';
import { chatWithYanki, getApiConfig, ChatMessage } from '../lib/apiwrapper';
import { startListening, stopListening, isSpeechAvailable } from '../lib/speech';
import { speak, stopSpeaking, addTTSListener } from '../lib/tts';
import { Message, AppMode } from '../lib/types';
import { saveChatMessage } from '../lib/storage';

const MODEL_LABEL: Record<string, string> = {
  fast: 'fast',
  fleet: 'fleet',
  deep: 'deep',
  web: 'web',
  code: 'code',
};

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: 'Selam, ben Yankı 🌙\n\nKulaklıktayken "dokun-konuş" — sor, ben takip edeyim.\n\n🎙️ Ortadaki tuşa bas, konuş. Hızlı cevap için fast, derin analiz için deep derim.',
      timestamp: Date.now(),
    },
  ]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<AppMode>('idle');
  const [partialText, setPartialText] = useState('');
  const [selectedModel, setSelectedModel] = useState<'fast' | 'fleet' | 'deep' | 'web'>('fast');
  const [ttsEnabled, setTtsEnabled] = useState(true);
  const [apiOk, setApiOk] = useState<boolean | null>(null);
  const flatRef = useRef<FlatList>(null);

  const cfg = getApiConfig();

  useEffect(() => {
    // API config check
    const ok = !!(cfg.url && cfg.key && !cfg.key.includes('buraya-gercek'));
    setApiOk(ok);
  }, []);

  useEffect(() => {
    const unsub = addTTSListener((s) => {
      if (s === 'speaking') setMode('speaking');
      else if (s === 'idle' && mode === 'speaking') setMode('idle');
    });
    return () => { unsub(); };
  }, [mode]);

  const addMessage = (m: Message) => {
    setMessages((prev) => [...prev, m]);
    // SQLite'a da yaz (fire-and-forget)
    saveChatMessage({
      id: m.id,
      role: m.role,
      content: m.content,
      model: m.model,
      createdAt: m.timestamp,
    });
    setTimeout(() => flatRef.current?.scrollToEnd({ animated: true }), 100);
  };

  const handleSend = async (textRaw?: string) => {
    const text = (textRaw ?? input).trim();
    if (!text) return;

    // Kullanıcı mesajı
    const userMsg: Message = { id: Date.now().toString(), role: 'user', content: text, timestamp: Date.now() };
    addMessage(userMsg);
    setInput('');
    setPartialText('');
    setMode('thinking');

    // Geçmişi hazırla (son 12 mesaj, token tasarrufu)
    const history: ChatMessage[] = messages
      .slice(-12)
      .filter((m) => !m.isError)
      .map((m) => ({ role: m.role, content: m.content }));

    // Yeni kullanıcı mesajını da ekle
    history.push({ role: 'user', content: text });

    try {
      if (!apiOk) {
        throw new Error('API ayarı eksik. .env dosyasında EXPO_PUBLIC_APIWRAPPER_URL ve KEY doldur, sonra rebuild et.');
      }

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
        await speak(reply, { language: /[a-zA-Z]{3,}/.test(reply) && !/[ğüşöçıİĞÜŞÖÇ]/.test(reply) ? 'en-US' : 'tr-TR' });
        setMode('idle');
      }
    } catch (e: any) {
      const errText = e?.message || String(e);
      addMessage({
        id: (Date.now() + 1).toString(),
        role: 'assistant',
        content: `⚠️ ${errText}\n\nİpucu: Ayarlar → ApiWrapper URL ve anahtarı kontrol et.`,
        timestamp: Date.now(),
        isError: true,
      });
      setMode('idle');
    }
  };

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

    // İzin kontrolü
    const available = await isSpeechAvailable();
    if (!available) {
      Alert.alert('Mikrofon', 'Bu cihazda SpeechRecognizer desteklenmiyor. Yazı ile devam edebilirsin.');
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
          onError: (err) => {
            setMode('idle');
            // Kullanıcı sustu / timeout gibi hatalarda partial varsa gönder
            if (partialText.trim()) handleSend(partialText);
            else if (!err.includes('7') && !err.includes('No match')) {
              // sessiz hata
            }
          },
          onEnd: () => {
            setMode('idle');
          },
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
    Alert.alert('Sohbeti temizle?', 'Tüm geçmiş silinecek.', [
      { text: 'İptal', style: 'cancel' },
      {
        text: 'Sil',
        style: 'destructive',
        onPress: () => {
          setMessages((m) => m.slice(0, 1));
          stopSpeaking();
        },
      },
    ]);
  };

  const openSettingsAlert = () => {
    Alert.alert(
      'Yankı Ayarları',
      `Model: ${selectedModel}\nSes: ${ttsEnabled ? 'açık' : 'kapalı'}\nAPI: ${cfg.url ? 'ayarlı ✅' : 'ayarlı değil ⚠️'}\n\nSunucular: Groq/NVIDIA/CF/Gemini (ApiWrapper otomatik yedekler)\nToken: ~1.500/istek ort.\n\nDeğişiklikler .env dosyasında.`,
      [
        { text: 'Kapat', style: 'cancel' },
        ...(cfg.url ? [{ text: 'API Test', onPress: () => handleSend('merhaba, test mesajı') } as const] : []),
      ]
    );
  };

  const models: Array<{ id: 'fast' | 'fleet' | 'deep' | 'web'; label: string; desc: string }> = [
    { id: 'fast', label: 'fast', desc: 'hızlı · sesli sohbet' },
    { id: 'fleet', label: 'fleet', desc: 'genel · varsayılan' },
    { id: 'deep', label: 'deep', desc: 'derin · analiz' },
    { id: 'web', label: 'web', desc: 'Exa · aramalı' },
  ];

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <YankiHeader onClear={handleClear} onSettings={openSettingsAlert} isConnected={!!apiOk} />

        {/* Model selector */}
        <View style={styles.modelBar}>
          {models.map((m) => (
            <Pressable
              key={m.id}
              onPress={() => setSelectedModel(m.id)}
              style={[styles.modelChip, selectedModel === m.id && styles.modelChipActive]}
            >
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
            <Text style={styles.warnText}>.env ayarı eksik — ApiWrapper URL/KEY ekle. Yazı ile deneyebilirsin ama AI yanıt veremez.</Text>
          </View>
        )}

        {/* Chat history */}
        <FlatList
          ref={flatRef}
          data={messages}
          keyExtractor={(i) => i.id}
          renderItem={({ item }) => <ChatBubble message={item} onSpeak={(t) => speak(t)} />}
          contentContainerStyle={styles.listContent}
          style={styles.list}
          onContentSizeChange={() => flatRef.current?.scrollToEnd({ animated: false })}
          ListFooterComponent={
            mode === 'thinking' ? (
              <View style={styles.thinkingRow}>
                <ActivityIndicator size="small" color={theme.colors.primary} />
                <Text style={styles.thinkingText}>Yankı düşünüyor…</Text>
              </View>
            ) : null
          }
        />

        {/* Dinleme önizleme */}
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

        {/* Waveform */}
        <View style={styles.waveWrap}>
          <Waveform active={mode === 'listening' || mode === 'speaking'} color={mode === 'speaking' ? '#F59E0B' : theme.colors.primary} />
          <Text style={styles.hint}>
            {mode === 'listening' ? 'Dinleniyor — bitince bırak' : mode === 'speaking' ? 'Sesle okunuyor' : mode === 'thinking' ? 'Yanıt hazırlanıyor' : 'Dokun ve konuş'}
          </Text>
        </View>

        {/* Mic */}
        <View style={styles.micArea}>
          <MicButton state={mode} onPress={handleMicPress} />
          <Text style={styles.micLabel}>
            {mode === 'listening' ? 'Dinliyorum · tekrar dokun → gönder' : mode === 'thinking' ? 'Düşünüyorum…' : mode === 'speaking' ? 'Okuyorum · dokun → durdur' : 'Mikrofona dokun'}
          </Text>
        </View>

        {/* Input */}
        <View style={styles.inputBar}>
          <View style={styles.inputWrap}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Yaz ya da konuş..."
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
          <Pressable
            onPress={() => handleSend()}
            disabled={!input.trim() || mode === 'thinking'}
            style={[styles.sendBtn, (!input.trim() || mode === 'thinking') && styles.sendBtnDisabled]}
          >
            {mode === 'thinking' ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Ionicons name="send" size={18} color={!input.trim() ? theme.colors.textDim : theme.colors.textOnPrimary} />
            )}
          </Pressable>
        </View>

        <Text style={styles.footerHint}>17:00–22:00 aktif · Faz 1b: Hey Yankı + kilitli ekran</Text>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.colors.background },
  flex: { flex: 1 },
  modelBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  modelChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  modelChipActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  modelChipText: { fontSize: 11, fontWeight: '700', letterSpacing: 0.6, color: theme.colors.textMuted, textTransform: 'uppercase' },
  modelChipTextActive: { color: theme.colors.textOnPrimary },
  ttsChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginLeft: 'auto',
  },
  ttsChipOn: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  warn: {
    flexDirection: 'row',
    gap: 8,
    margin: 12,
    padding: 10,
    borderRadius: 10,
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#F59E0B',
    alignItems: 'center',
  },
  warnText: { flex: 1, fontSize: 12, color: '#92400E', lineHeight: 16 },
  list: { flex: 1 },
  listContent: { paddingVertical: 12, paddingBottom: 8 },
  thinkingRow: { flexDirection: 'row', gap: 8, alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
  thinkingText: { fontSize: 12, color: theme.colors.textMuted, fontStyle: 'italic' },
  previewBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  previewDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: theme.colors.primary },
  previewLabel: { fontSize: 11, fontWeight: '700', color: theme.colors.primary, textTransform: 'uppercase', letterSpacing: 0.5 },
  previewText: { flex: 1, fontSize: 13, color: theme.colors.text, fontStyle: 'italic' },
  stopBtn: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: theme.colors.surfaceElevated, borderWidth: 1, borderColor: theme.colors.border },
  stopText: { fontSize: 11, color: theme.colors.textMuted, fontWeight: '600' },
  waveWrap: { alignItems: 'center', paddingTop: 8 },
  hint: { fontSize: 11, color: theme.colors.textDim, letterSpacing: 0.4, marginTop: 4 },
  micArea: { alignItems: 'center', paddingTop: 4, paddingBottom: 8 },
  micLabel: { fontSize: 12, color: theme.colors.textMuted, marginTop: -8, marginBottom: 4 },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: theme.colors.backgroundWarm,
  },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  input: { flex: 1, fontSize: 15, color: theme.colors.text, paddingVertical: 10, maxHeight: 100 },
  clearInput: { padding: 4, marginLeft: 6 },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendBtnDisabled: { backgroundColor: theme.colors.surfaceElevated, borderWidth: 1, borderColor: theme.colors.border },
  footerHint: { textAlign: 'center', fontSize: 10, color: theme.colors.textDim, paddingVertical: 6, letterSpacing: 0.3 },
});
