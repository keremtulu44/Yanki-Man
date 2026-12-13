import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Card, Pill, SectionTitle, Segmented, Toggle } from '../ui/kit';
import { Prefs } from '../../lib/settings';
import { getTurkishVoices, speakSample, stopSpeaking, VoiceOption } from '../../lib/tts';
import { tap as hapticTap } from '../../lib/haptics';
import { openTtsInstallScreen } from '../../lib/permissions';
import { ensureMicPermission } from '../../lib/speech';
import { requestNotificationPermissions } from '../../lib/reminders';
import { AZURE_TTS_VOICES, getAzureTtsConfig, saveAzureTtsConfig } from '../../lib/azure-tts';

/**
 * Ses sayfası.
 *
 * Azure Speech Neural is the optional online voice provider. If it is not
 * configured or a request fails, speech falls back to the device TTS engine.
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
  const [azureVoice, setAzureVoice] = useState<string>(AZURE_TTS_VOICES[0].id);
  const [azureReady, setAzureReady] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setVoices(null);
    const [list, azure] = await Promise.all([getTurkishVoices(), getAzureTtsConfig()]);
    setVoices(list);
    setAzureVoice(azure.voice);
    setAzureReady(!!azure.key && !!azure.region);
  }, []);

  useEffect(() => {
    if (visible) load();
    else stopSpeaking().catch(() => {});
  }, [visible, load]);

  const preview = useCallback(
    async (id: string | null) => {
      hapticTap();
      setPreviewing(id ?? 'auto');
      setPreviewError(null);
      try {
        let failureReason = '';
        const played = await speakSample(id, prefs.pitch, prefs.naturalVoice, (message) => { failureReason = message; });
        if (!played) setPreviewError(failureReason || 'Örnek ses çalınamadı. Android’in Türkçe konuşma motorunu ve medya ses düzeyini kontrol et.');
      } finally {
        setPreviewing(null);
      }
    },
    [prefs.pitch, prefs.naturalVoice]
  );

  const previewDeviceDefault = useCallback(async () => {
    hapticTap();
    setPreviewing('device-default');
    setPreviewError(null);
    try {
      // Bypass Azure and any stale saved voice ID; ask Android for its current
      // configured tr-TR engine voice, even if enumeration is temporarily empty.
      let failureReason = '';
      const played = await speakSample(null, prefs.pitch, false, (message) => { failureReason = message; });
      if (!played) setPreviewError(failureReason || 'Android’in varsayılan Türkçe sesi Yankı içinden başlatılamadı.');
    } finally {
      setPreviewing(null);
    }
  }, [prefs.pitch]);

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
    <Sheet visible={visible} onClose={onClose} title="Ses" subtitle="Azure Neural veya cihazındaki Türkçe sesler">
      <Card style={{ gap: 10 }}>
        <SectionTitle title="Okuma" icon="volume-medium-outline" />
        <Toggle
          value={prefs.tts}
          onChange={(v) => onChangePrefs({ tts: v })}
          label="Yanıtları sesli oku"
          hint="Kulaklıkta yanıtı doğrudan duyarsın"
        />
        {Platform.OS === 'android' ? (
          <Toggle
            value={prefs.handsFreeReminderReplies}
            onChange={async (v) => {
              if (v) {
                const [micGranted, notificationsGranted] = await Promise.all([
                  ensureMicPermission(),
                  requestNotificationPermissions(),
                ]);
                if (!micGranted || !notificationsGranted) {
                  Alert.alert(
                    'Eller serbest hatırlatma açılamadı',
                    'Arka plandaki sesli hatırlatma için mikrofon ve bildirim izinleri gerekir. İzinleri verdikten sonra yeniden aç.',
                  );
                  return;
                }
              }
              onChangePrefs({ handsFreeReminderReplies: v });
            }}
            label="Hatırlatıcıda sesli sor ve dinle"
            hint="Açıkken zamanı gelen hatırlatıcıyı Yankı okur ve görünür servis bildirimiyle en fazla 5 sn yanıt dinler. Android mikrofon göstergesi görünür."
          />
        ) : null}
        <Toggle
          value={prefs.naturalVoice}
          onChange={(v) => onChangePrefs({ naturalVoice: v })}
          label="Azure’ı kullan, gerekirse cihaz sesine dön"
          hint="Kapalıysa seçili yerel Türkçe ses kullanılır"
        />
        <Text style={styles.hint}>Azure Neural sesi · {azureReady ? 'çevrimiçi hazır' : 'önce Ayarlar’dan anahtar ve bölge gir'}</Text>
        <Segmented
          options={AZURE_TTS_VOICES.map((voice) => ({
            id: voice.id,
            label: voice.id.includes('Ahmet') ? 'Ahmet' : 'Emel',
          }))}
          value={azureVoice}
          onChange={(id) => {
            setAzureVoice(id);
            saveAzureTtsConfig({ voice: id }).catch(() => {});
          }}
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
          Hız ve perde Azure Neural sesine SSML üzerinden uygulanır; yerel yedek seste de cihaz motorunun desteklediği ölçüde kullanılır.
        </Text>
        {previewError ? <Text style={styles.errorHint}>{previewError}</Text> : null}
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
            <Text style={styles.empty}>Android şu anda Türkçe ses listesini Yankı’ya vermedi.</Text>
            <Text style={styles.hint}>
              Bu, paketin silindiğini kanıtlamaz. Önce cihazın seçili Türkçe sesini doğrudan dene; listeyi yenile veya gerekirse Android konuşma ayarlarını aç.
            </Text>
            <Pressable onPress={previewDeviceDefault} style={styles.installBtn} accessibilityRole="button">
              {previewing === 'device-default'
                ? <ActivityIndicator size="small" color={theme.colors.textOnPrimary} />
                : <Ionicons name="play" size={14} color={theme.colors.textOnPrimary} />}
              <Text style={styles.installText}>Cihazın varsayılan sesini dene</Text>
            </Pressable>
            <Pressable onPress={() => load()} style={styles.moreBtn} accessibilityRole="button">
              <Text style={styles.moreText}>Ses listesini yeniden dene</Text>
              <Ionicons name="refresh" size={13} color={theme.colors.primary} />
            </Pressable>
            <Pressable onPress={() => openTtsInstallScreen()} style={styles.moreBtn} accessibilityRole="button">
              <Text style={styles.moreText}>Android konuşma ayarlarını aç</Text>
              <Ionicons name="settings-outline" size={13} color={theme.colors.primary} />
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
        Azure etkinse seçtiğin Neural ses kullanılır. Azure bilgileri eksikse veya bağlantı kurulamazsa cihazın yerel Türkçe konuşma motoru devreye girer.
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
  errorHint: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.error, lineHeight: 15 },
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
