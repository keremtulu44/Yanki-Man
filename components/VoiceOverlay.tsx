import React from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';
import { Orb, OrbState } from './Orb';
import { Waveform } from './Waveform';

export function VoiceOverlay({
  visible,
  state,
  transcript,
  inputSource,
  routeLabel,
  onCancel,
  onStop,
  onSend,
  onEditTranscript,
}: {
  visible: boolean;
  state: OrbState;
  transcript: string;
  inputSource?: string;
  routeLabel?: string;
  onCancel: () => void;
  onStop?: () => void;
  onSend?: (text: string) => void;
  onEditTranscript?: (text: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const starting = state === 'starting';
  const listening = state === 'listening';
  const guidance = starting
    ? `Mikrofon hazırlanıyor · ${inputSource || 'giriş kaynağı doğrulanıyor'}`
    : listening
      ? `Mikrofon açık · ${inputSource || 'giriş kaynağı doğrulanmadı'}`
      : state === 'thinking' ? 'Mikrofon kapalı · İsteğini hazırlıyorum' : state === 'speaking' ? 'Mikrofon kapalı · Yankı konuşuyor' : 'Mikrofon kapalı';

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel} statusBarTranslucent>
      <View style={styles.root}>
        <LinearGradient colors={['#0B1513', '#080A0A', '#060707']} style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={[...theme.gradients.hero]}
          style={[styles.topGlow, { height: 320 }]}
          pointerEvents="none"
        />

        <View style={[styles.top, { paddingTop: insets.top + 16 }]}>
          <Text style={styles.brand}>YANKI</Text>
          <Text style={styles.state}>
            {starting ? 'MİKROFON HAZIRLANIYOR' : listening ? 'DİNLİYORUM' : state === 'thinking' ? 'DÜŞÜNÜYORUM' : state === 'speaking' ? 'KONUŞUYORUM' : 'HAZIR'}
          </Text>
          <View style={styles.statusPill} accessibilityLiveRegion="polite">
            <View style={[styles.statusDot, !listening && styles.statusDotMuted]} />
            <Text style={styles.statusHint}>{guidance}</Text>
          </View>
        </View>

        <View style={styles.center}>
          <Orb state={state} size={236} />
          <View style={styles.wave}>
            <Waveform active={listening || state === 'speaking'} height={30} color={state === 'speaking' ? theme.colors.accent : theme.colors.primary} />
          </View>

          <View style={styles.transcriptCard}>
            {starting || listening || state === 'thinking' || state === 'speaking' ? (
              <Text style={styles.transcript} numberOfLines={5}>
                {starting ? transcript || 'Mikrofonu hazırlıyorum. Hazır olduğunu doğrulayınca seni dinleyeceğim.' : listening ? transcript || 'Seni dinliyorum. Ne yapmak istersin?' : transcript || guidance}
              </Text>
            ) : (
              <TextInput
                value={transcript}
                onChangeText={onEditTranscript}
                placeholder="Bir şey söyle ya da yaz"
                placeholderTextColor={theme.colors.textDim}
                style={[styles.transcript, styles.transcriptInput]}
                multiline
                numberOfLines={4}
              />
            )}
            {routeLabel ? (
              <View style={styles.routePill}>
                <Ionicons name="sparkles" size={10} color={theme.colors.primary} />
                <Text style={styles.routeText}>{routeLabel}</Text>
              </View>
            ) : null}
          </View>
        </View>

        <View style={[styles.actions, { paddingBottom: Math.max(insets.bottom, 18) + 8 }]}>
          <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button" accessibilityLabel="Mikrofon oturumunu kapat">
            <Ionicons name="close" size={22} color={theme.colors.textMuted} />
          </Pressable>

          {state === 'speaking' && onStop ? (
            <Pressable onPress={onStop} style={styles.main} accessibilityRole="button" accessibilityLabel="Konuşmayı kes ve dinlemeye başla">
              <LinearGradient colors={[...theme.gradients.amber]} style={styles.mainGradient}>
                <Ionicons name="mic" size={22} color="#2A1904" />
                <Text style={styles.mainText}>Kes ve dinle</Text>
              </LinearGradient>
            </Pressable>
          ) : state === 'thinking' ? (
            <View style={[styles.main, styles.working]} accessibilityRole="progressbar" accessibilityLabel="Yanıt hazırlanıyor, mikrofon kapalı">
              <Ionicons name="hourglass-outline" size={18} color={theme.colors.primary} />
              <Text style={styles.workingText}>Yanıt hazırlanıyor</Text>
            </View>
          ) : starting ? (
            <View style={[styles.main, styles.working]} accessibilityRole="progressbar" accessibilityLabel="Mikrofon hazırlanıyor; henüz dinlemiyor">
              <ActivityIndicator size="small" color={theme.colors.warning} />
              <Text style={[styles.workingText, { color: theme.colors.warning }]}>Mikrofon açılıyor</Text>
            </View>
          ) : (
            <Pressable
              onPress={() => onSend?.(transcript)}
              disabled={!transcript.trim()}
              style={[styles.main, !transcript.trim() && { opacity: 0.4 }]}
              accessibilityRole="button"
              accessibilityLabel="Gönder"
            >
              <LinearGradient colors={[...theme.gradients.teal]} style={styles.mainGradient}>
                <Ionicons name="arrow-up" size={22} color={theme.colors.textOnPrimary} />
                <Text style={styles.mainText}>Gönder</Text>
              </LinearGradient>
            </Pressable>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between' },
  topGlow: { position: 'absolute', top: 0, left: 0, right: 0 },
  top: { alignItems: 'center', gap: 2, paddingHorizontal: 24 },
  brand: { ...theme.type.overline, color: theme.colors.textDim, letterSpacing: 4 },
  state: { ...theme.type.label, color: theme.colors.primary, letterSpacing: 2.6, fontSize: 11 },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 12, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, borderWidth: 1, borderColor: 'rgba(53,224,191,0.20)', backgroundColor: 'rgba(53,224,191,0.07)' },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: theme.colors.primary },
  statusDotMuted: { opacity: 0.45 },
  statusHint: { ...theme.type.caption, color: theme.colors.textMuted, fontSize: 11 },
  center: { alignItems: 'center', gap: 12, paddingHorizontal: 24 },
  wave: { marginTop: -6 },
  transcriptCard: {
    minHeight: 76,
    width: '100%',
    borderRadius: theme.radii.lg,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: theme.colors.border,
    padding: 14,
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transcript: { ...theme.type.bodyMedium, color: theme.colors.text, textAlign: 'center' },
  transcriptInput: { minHeight: 54, width: '100%', textAlignVertical: 'top' },
  routePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.2)',
  },
  routeText: { fontSize: 10, fontFamily: theme.fonts.bold, color: theme.colors.primary },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingHorizontal: 24 },
  cancel: {
    width: 54,
    height: 54,
    borderRadius: 27,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  main: { flex: 1, maxWidth: 230, borderRadius: 27, overflow: 'hidden' },
  working: { height: 54, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: 'rgba(53,224,191,0.08)', borderWidth: 1, borderColor: 'rgba(53,224,191,0.22)' },
  workingText: { ...theme.type.label, fontSize: 14, color: theme.colors.primary },
  mainGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 54,
    paddingHorizontal: 26,
  },
  mainText: { ...theme.type.label, fontSize: 14, color: theme.colors.textOnPrimary },
});
