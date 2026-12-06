import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Card, Pill, SectionTitle, Segmented, Toggle } from '../ui/kit';
import { Prefs } from '../../lib/settings';
import { getTurkishVoices, speakSample, stopSpeaking, VoiceOption } from '../../lib/tts';
import { tap as hapticTap } from '../../lib/haptics';
import { openTtsInstallScreen } from '../../lib/permissions';

/**
 * Ses sayfası.
 *
 * Şikâyet: "sesli okuma kadın ve kötü."
 * Android'de Türkçe TTS'in doğal seçenekleri: Google konuşma sentezi →
 * Ayarlar → Metin okuma → Türkçe (Türkiye) sesleri. Erkek ses çoğu cihazda
 * yok/sınırlı; "network" (çevrimiçi) sesler cihazdaki sentetik sesten çok daha
 * doğal. Bu sayfa: önce otomatik en doğal seçim, sonra liste + örnek + perde.
 */
const PITCHES = [
  { id: '1.06', label: 'Doğal', value: 1.06 },
  { id: '0.98', label: 'Sıcak', value: 0.98 },
  { id: '0.88', label: 'Tok', value: 0.88 },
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
  const [showAll, setShowAll] = useState(false);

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
      try {
        await speakSample(id, prefs.pitch);
      } finally {
        setPreviewing(null);
      }
    },
    [prefs.pitch]
  );

  const select = useCallback(
    (id: string | null) => {
      hapticTap();
      onChangePrefs({ voiceId: id, naturalVoice: id === null });
    },
    [onChangePrefs]
  );

  const currentPitch = String(prefs.pitch ?? 0.88);
  // İlk ekranda yalnızca en iyi 5 sesi göster; "tümünü göster" ile hepsi.
  const visibleVoices = voices ? (showAll ? voices : voices.slice(0, 5)) : [];

  return (
    <Sheet visible={visible} onClose={onClose} title="Ses" subtitle="Cihazındaki Türkçe sesler · örnek dinleyip seç">
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Okuma" icon="volume-medium-outline" />
        <Toggle
          value={prefs.tts}
          onChange={(v) => onChangePrefs({ tts: v })}
          label="Yanıtları sesli oku"
          hint="Kulaklıkta yanıtı doğrudan duyarsın"
        />
        <Toggle
          value={prefs.naturalVoice}
          onChange={(v) => onChangePrefs({ naturalVoice: v })}
          label="En doğal sesi kendim seç"
          hint="Çevrimiçi ses varsa onu, yoksa yüksek kaliteyi kullanır"
        />
        <Segmented
          options={PITCHES.map((p) => ({ id: p.id, label: p.label }))}
          value={PITCHES.some((p) => p.id === currentPitch) ? currentPitch : '0.98'}
          onChange={(id) => {
            const p = PITCHES.find((x) => x.id === id);
            if (p) onChangePrefs({ pitch: p.value });
          }}
        />
        <Text style={styles.hint}>
          Perde yükseldikçe daha aydınlık; "Tok" daha derin durur. Robotlaşma genellikle cihazdaki
          sesin kalitesinden gelir — aşağıdaki listeden farklı bir ses dene.
        </Text>
      </Card>

      <Card style={{ gap: 8 }}>
        <SectionTitle
          title="Sesler"
          icon="mic-outline"
          right={voices && voices.length > 0 ? <Pill size="sm" tone="neutral" label={`${voices.length} ses`} /> : undefined}
        />

        {voices === null ? (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.primary} />
            <Text style={styles.hint}>Sesler okunuyor…</Text>
          </View>
        ) : voices.length === 0 ? (
          <View style={{ gap: 8 }}>
            <Text style={styles.empty}>Cihazda Türkçe ses bulunamadı.</Text>
            <Text style={styles.hint}>
              Bu durumda Yankı cihazın varsayılan sesiyle okur. Daha iyi bir ses için Türkçe
              konuşma sentezi paketini indirmen gerekir.
            </Text>
            <Pressable onPress={() => openTtsInstallScreen()} style={styles.installBtn} accessibilityRole="button">
              <Ionicons name="download-outline" size={14} color={theme.colors.textOnPrimary} />
              <Text style={styles.installText}>Dil paketi ayarlarını aç</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Row
              title="Otomatik (önerilen)"
              subtitle="Yankı en doğal sesi seçer"
              selected={!prefs.voiceId}
              previewing={previewing === 'auto'}
              onPress={() => select(null)}
              onPreview={() => preview(null)}
              badge={prefs.naturalVoice ? 'akıllı' : undefined}
            />
            {visibleVoices.map((v) => (
              <Row
                key={v.id}
                title={v.name}
                subtitle={[
                  v.gender !== 'bilinmiyor' ? v.gender : 'Türkçe',
                  /enhanced|high/i.test(v.quality || '') ? 'yüksek kalite' : null,
                  v.network ? 'çevrimiçi · daha doğal' : 'çevrimdışı',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                selected={prefs.voiceId === v.id}
                previewing={previewing === v.id}
                onPress={() => select(v.id)}
                onPreview={() => preview(v.id)}
                badge={v.network ? 'doğal' : undefined}
              />
            ))}
            {!showAll && voices.length > 5 ? (
              <Pressable onPress={() => setShowAll(true)} style={styles.moreBtn} accessibilityRole="button">
                <Text style={styles.moreText}>Tümünü göster ({voices.length})</Text>
                <Ionicons name="chevron-down" size={13} color={theme.colors.primary} />
              </Pressable>
            ) : null}
          </>
        )}
      </Card>

      <Text style={styles.footnote}>
        Ses kalitesi telefonun konuşma sentezi motoruna bağlı. Samsung / Xiaomi'de
        Ayarlar → Ses → Konuşma hizmeti → Google seçmek genelde en doğal sonucu verir.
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
  badge,
}: {
  title: string;
  subtitle: string;
  selected: boolean;
  previewing: boolean;
  onPress: () => void;
  onPreview: () => void;
  badge?: string;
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
        <View style={styles.titleRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {title}
          </Text>
          {badge ? (
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{badge}</Text>
            </View>
          ) : null}
        </View>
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
  installBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.primary,
  },
  installText: { ...theme.type.label, fontSize: 12, color: theme.colors.textOnPrimary },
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
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rowTitle: { ...theme.type.bodySm, color: theme.colors.text, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  rowSub: { ...theme.type.caption, color: theme.colors.textDim, fontSize: 10.5 },
  badge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: 999,
    backgroundColor: 'rgba(240,180,120,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(240,180,120,0.32)',
  },
  badgeText: { fontSize: 8.5, fontFamily: theme.fonts.bold, color: theme.colors.accent },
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
  moreBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  moreText: { ...theme.type.label, fontSize: 11.5, color: theme.colors.primary },
});
