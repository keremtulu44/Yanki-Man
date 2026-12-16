import React from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';
import { AppMode } from '../lib/types';

export function Composer({
  value,
  onChangeText,
  onSend,
  onMic,
  onStop,
  onQuickActions,
  mode,
  inputSource,
  disabled,
  queued,
  onClearQueue,
}: {
  value: string;
  onChangeText: (t: string) => void;
  onSend: () => void;
  onMic: () => void;
  onStop?: () => void;
  onQuickActions: () => void;
  mode: AppMode;
  inputSource?: string;
  disabled?: boolean;
  /** İş sürerken sıraya alınmış mesajlar — GÖRÜNÜR olmalı */
  queued?: string[];
  onClearQueue?: () => void;
}) {
  const starting = mode === 'starting';
  const listening = mode === 'listening';
  const thinking = mode === 'thinking';
  const speaking = mode === 'speaking';
  const canSend = !!value.trim() && !thinking;

  return (
    <View style={styles.wrap}>
      {queued && queued.length > 0 ? (
        <View style={styles.queueRow}>
          <Ionicons name="time-outline" size={12} color={theme.colors.accent} />
          <Text style={styles.queueText} numberOfLines={1}>
            {queued.length} istek sırada: {queued[0]}
          </Text>
          <Pressable onPress={onClearQueue} hitSlop={8} accessibilityLabel="Kuyruğu temizle">
            <Text style={styles.queueClear}>temizle</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={styles.row}>
        <Pressable
          onPress={onQuickActions}
          style={({ pressed }) => [styles.plus, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel="Hızlı işlemler"
        >
          <Ionicons name="add" size={20} color={theme.colors.textMuted} />
        </Pressable>

        <View style={styles.inputShell}>
          <TextInput
            value={value}
            onChangeText={onChangeText}
            placeholder={starting ? 'Mikrofon hazırlanıyor…' : listening ? 'Dinliyorum…' : 'Bir şey sor…'}
            placeholderTextColor={theme.colors.textDim}
            style={styles.input}
            multiline
            maxLength={2000}
            editable={!listening && !starting}
            blurOnSubmit={false}
            onSubmitEditing={() => canSend && onSend()}
            returnKeyType="send"
            accessibilityLabel="Mesaj yaz"
          />
        </View>

        <Pressable
          onPress={speaking && onStop ? onStop : onMic}
          style={({ pressed }) => [
            styles.mic,
            starting && styles.micStarting,
            listening && styles.micActive,
            speaking && styles.micSpeaking,
            pressed && { opacity: 0.75 },
          ]}
          accessibilityRole="button"
          accessibilityLabel={speaking ? 'Konuşmayı kes ve dinlemeye başla' : starting ? 'Mikrofon başlatılıyor; dokunarak iptal et' : listening ? 'Dinlemeyi bitir ve gönder' : 'Sesle sor'}
        >
          <Ionicons
            name={speaking ? 'stop' : starting ? 'hourglass-outline' : listening ? 'mic' : 'mic-outline'}
            size={19}
            color={listening ? theme.colors.textOnPrimary : speaking ? '#2A1904' : starting ? theme.colors.warning : theme.colors.textWarm}
          />
        </Pressable>

        <Pressable
          onPress={onSend}
          disabled={!canSend || disabled}
          style={({ pressed }) => [styles.sendWrap, (!canSend || disabled) && styles.sendDisabled, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          accessibilityLabel="Gönder"
        >
          {thinking ? (
            <ActivityIndicator size="small" color={theme.colors.textOnPrimary} />
          ) : (
            <LinearGradient
              colors={canSend ? [...theme.gradients.teal] : ['#2A302E', '#222826']}
              style={styles.sendGradient}
            >
              <Ionicons name="arrow-up" size={19} color={canSend ? theme.colors.textOnPrimary : theme.colors.textDim} />
            </LinearGradient>
          )}
        </Pressable>
      </View>
      {starting || listening || thinking || speaking ? (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {starting
            ? `Mikrofon hazırlanıyor; henüz hazır olduğunu doğrulamadım${inputSource ? ` · ${inputSource}` : ''}. İptal etmek için mikrofona dokun.`
            : listening
              ? `Mikrofon açık · ${inputSource || 'giriş kaynağı doğrulanmadı'} · bitirmek için mikrofona dokun.`
              : thinking ? 'Mikrofon kapalı · yanıtını hazırlıyorum.' : 'Mikrofon kapalı · Yankı konuşuyor.'}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  queueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingBottom: 6,
  },
  queueText: { flex: 1, fontSize: 11.5, color: theme.colors.accent, fontFamily: 'Manrope_500Medium' },
  queueClear: { fontSize: 11.5, color: theme.colors.textDim, fontFamily: 'Manrope_600SemiBold' },
  wrap: {
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    backgroundColor: '#0B0E0D',
    paddingHorizontal: 10,
    paddingTop: 9,
    paddingBottom: Platform.OS === 'ios' ? 8 : 9,
    gap: 5,
  },
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: 7 },
  plus: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  inputShell: {
    flex: 1,
    minHeight: 42,
    maxHeight: 118,
    borderRadius: 16,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingHorizontal: 13,
    justifyContent: 'center',
  },
  input: {
    ...theme.type.body,
    color: theme.colors.text,
    paddingTop: Platform.OS === 'ios' ? 10 : 8,
    paddingBottom: Platform.OS === 'ios' ? 10 : 8,
    maxHeight: 104,
  },
  mic: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  micStarting: { backgroundColor: 'rgba(240,180,120,0.10)', borderColor: theme.colors.warning },
  micActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  micSpeaking: { backgroundColor: theme.colors.accent, borderColor: theme.colors.accent },
  sendWrap: { width: 42, height: 42, borderRadius: 14, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  sendDisabled: { backgroundColor: theme.colors.surface, borderWidth: 1, borderColor: theme.colors.border },
  sendGradient: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  hint: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, textAlign: 'center' },
});
