import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Card, Pill, SectionTitle, Segmented } from '../ui/kit';
import { Prefs } from '../../lib/settings';
import { getTurkishVoices, speakSample, stopSpeaking, VoiceOption } from '../../lib/tts';
import { tap as hapticTap } from '../../lib/haptics';

const PITCHES = [
  { id: '1', label: 'Doğal', value: 1.0 },
  { id: '0.9', label: 'Derin', value: 0.9 },
  { id: '0.75', label: 'Çok derin', value: 0.75 },
];

export function VoiceSheet({
  visible,
  onClose,
  prefs,
  onChangePrefs,
}: {
  visible: boolean;
  onClose: () => void;
  prefs: Prefs;
  onChangePrefs: (patch: Partial<Prefs>) => void;
}) {
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);

  const load = useCallback(async () => {
    setVoices(null);
    const list = await getTurkishVoices();
    setVoices(list);
  }, []);

  useEffect(() => {
    if (visible) load();
    else stopSpeaking().catch(() => {});
  }, [visible, load]);

  const preview = useCallback(
    async (id: string | null) => {
      hapticTap();
      setPreviewing(id ?? 'auto');
      await speakSample(id, prefs.pitch);
      setPreviewing(null);
    },
    [prefs.pitch]
  );

  const select = useCallback(
    (id: string | null) => {
      hapticTap();
      onChangePrefs({ voiceId: id });
    },
    [onChangePrefs]
  );

  const currentPitch = String(prefs.pitch ?? 0.9);

  return (
    <Sheet visible={visible} onClose={onClose} title="Ses" subtitle="Cihazındaki Türkçe sesler · örnek dinleyip seç">
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Ses tonu" icon="options-outline" />
        <Segmented
          options={PITCHES.map((p) => ({ id: p.id, label: p.label }))}
          value={PITCHES.some((p) => p.id === currentPitch) ? currentPitch : '0.9'}
          onChange={(id) => {
            const p = PITCHES.find((x) => x.id === id);
            if (p) onChangePrefs({ pitch: p.value });
          }}
        />
        <Text style={styles.hint}>
          Düşük perde daha tok ve daha az “robot” durur. Hız Ayarlar’daki değerle aynı kalır.
        </Text>
      </Card>

      <Card style={{ gap: 8 }}>
        <SectionTitle
          title="Sesler"
          icon="mic-outline"
          right={
            voices && voices.length > 0 ? (
              <Pill size="sm" tone="neutral" label={`${voices.length} ses`} />
            ) : undefined
          }
        />

        {voices === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text style={styles.hint}>Sesler okunuyor…</Text>
          </View>
        ) : voices.length === 0 ? (
          <View style={{ gap: 6 }}>
            <Text style={styles.empty}>Cihazda Türkçe ses bulunamadı.</Text>
            <Text style={styles.hint}>
              Google uygulaması → Ayarlar → Ses ve konuşma → Konuşma hizmeti → Ayarlar → Türkçe ses
              verisini indir. Sonra bu sayfayı yeniden aç.
            </Text>
          </View>
        ) : (
          <>
            <Row
              title="Otomatik"
              subtitle="En uygun Türkçe sesi Yankı seçer"
              selected={!prefs.voiceId}
              previewing={previewing === 'auto'}
              onPress={() => select(null)}
              onPreview={() => preview(null)}
            />
            {voices.map((v) => (
              <Row
                key={v.id}
                title={v.name}
                subtitle={[
                  v.gender !== 'bilinmiyor' ? v.gender : 'türkçe',
                  /enhanced|high/i.test(v.quality || '') ? 'yüksek kalite' : null,
                  /network|cloud/i.test(v.id) ? 'çevrimiçi' : 'çevrimdışı',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                selected={prefs.voiceId === v.id}
                previewing={previewing === v.id}
                onPress={() => select(v.id)}
                onPreview={() => preview(v.id)}
              />
            ))}
          </>
        )}
      </Card>

      <Text style={styles.footnote}>
        Not: ses kalitesi telefonun konuşma sentezi motoruna bağlıdır. Samsung / Xiaomi cihazlarda
        Google Konuşma Sentezi’ni varsayılan yapmak genelde en doğal sonucu verir.
      </Text>
    </Sheet>
  );
}

function Row({
  title,
  subtitle,
  selected,
  previewing,
  onPress,
  onPreview,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  previewing: boolean;
  onPress: () => void;
  onPreview: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.row, selected && styles.rowActive]}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title} sesi`}
    >
      <Ionicons
        name={selected ? 'radio-button-on' : 'radio-button-off'}
        size={18}
        color={selected ? theme.colors.primary : theme.colors.textDim}
      />
      <View style={{ flex: 1, gap: 1 }}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.rowSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Pressable onPress={onPreview} hitSlop={8} style={styles.play} accessibilityLabel="Örnek dinle">
        {previewing ? (
          <ActivityIndicator size="small" color={theme.colors.primary} />
        ) : (
          <Ionicons name="play" size={14} color={theme.colors.primary} />
        )}
      </Pressable>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  hint: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 15 },
  footnote: {
    ...theme.type.caption,
    fontSize: 10,
    color: theme.colors.textDim,
    lineHeight: 15,
    paddingHorizontal: 4,
    paddingBottom: 8,
  },
  loading: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 },
  empty: { ...theme.type.bodySm, color: theme.colors.text, fontWeight: '600' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: theme.radii.md,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'transparent',
    minHeight: 48,
  },
  rowActive: { borderColor: 'rgba(53,224,191,0.35)', backgroundColor: theme.colors.primaryGlow },
  rowTitle: { ...theme.type.bodySm, color: theme.colors.text, fontSize: 13, fontWeight: '600' },
  rowSub: { ...theme.type.caption, color: theme.colors.textDim, fontSize: 10.5 },
  play: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
});
