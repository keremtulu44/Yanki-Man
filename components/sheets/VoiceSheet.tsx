import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Card, Pill, SectionTitle, Segmented, Toggle } from '../ui/kit';
import { Prefs } from '../../lib/settings';
import { getTtsEngines, getTurkishVoices, speak, speakSample, stopSpeaking, VoiceOption } from '../../lib/tts';
import { nativeTtsAvailable, type NativeTtsEngine } from '../../lib/tts-native';
import { tap as hapticTap } from '../../lib/haptics';
import { openTtsInstallScreen } from '../../lib/permissions';
import { ensureMicPermission } from '../../lib/speech';
import { requestNotificationPermissions } from '../../lib/reminders';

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
  const [engines, setEngines] = useState<NativeTtsEngine[] | null>(null);
  const [previewing, setPreviewing] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [greetingDraft, setGreetingDraft] = useState('');
  const [vocativeDraft, setVocativeDraft] = useState('');

  useEffect(() => {
    if (!visible) return;
    setGreetingDraft(prefs.voiceGreetingPool.join('\n'));
    setVocativeDraft(prefs.voiceVocatives.join(', '));
  }, [visible, prefs.voiceGreetingPool, prefs.voiceVocatives]);

  const commitGreetingPool = useCallback(() => {
    const pool = greetingDraft.split(/\r?\n/).map((item) => item.trim().slice(0, 160)).filter(Boolean).slice(0, 12);
    onChangePrefs({ voiceGreetingPool: pool });
  }, [greetingDraft, onChangePrefs]);

  const commitVocatives = useCallback(() => {
    const vocatives = vocativeDraft.split(',').map((item) => item.trim().slice(0, 32)).filter(Boolean).slice(0, 8);
    onChangePrefs({ voiceVocatives: vocatives });
  }, [vocativeDraft, onChangePrefs]);

  const previewGreeting = useCallback(async () => {
    const firstGreeting = greetingDraft.split(/\r?\n/).map((item) => item.trim()).find(Boolean)
      ?? prefs.voiceGreetingPool[0];
    if (!firstGreeting) return;
    const firstVocative = vocativeDraft.split(',').map((item) => item.trim()).find(Boolean);
    const text = firstVocative ? `${firstVocative}, ${firstGreeting}` : firstGreeting;
    hapticTap();
    setPreviewing('greeting');
    setPreviewError(null);
    try {
      let failureReason = '';
      const played = await speak(text, {
        language: 'tr-TR',
        rate: prefs.rate,
        pitch: prefs.pitch,
        preferVoiceId: prefs.naturalVoice ? null : prefs.voiceId,
        onError: (message) => { failureReason = message; },
      });
      if (!played) setPreviewError(failureReason || 'Karşılama örneği okunamadı. Türkçe TTS motorunu kontrol et.');
    } finally {
      setPreviewing(null);
    }
  }, [greetingDraft, vocativeDraft, prefs.voiceGreetingPool, prefs.rate, prefs.pitch, prefs.naturalVoice, prefs.voiceId]);

  const load = useCallback(async () => {
    setVoices(null);
    const [list, installed] = await Promise.all([getTurkishVoices(), getTtsEngines()]);
    setVoices(list);
    setEngines(installed);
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
        const played = await speakSample(id, prefs.pitch, (message) => { failureReason = message; });
        if (!played) setPreviewError(failureReason || 'Örnek ses çalınamadı. Android’in Türkçe konuşma motorunu ve medya ses düzeyini kontrol et.');
      } finally {
        setPreviewing(null);
      }
    },
    [prefs.pitch]
  );

  const previewDeviceDefault = useCallback(async () => {
    hapticTap();
    setPreviewing('device-default');
    setPreviewError(null);
    try {
      // Bypass online speech and any stale saved voice ID; ask Android for its current
      // configured tr-TR engine voice, even if enumeration is temporarily empty.
      let failureReason = '';
      const played = await speakSample(null, prefs.pitch, (message) => { failureReason = message; }, true);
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
    <Sheet visible={visible} onClose={onClose} title="Ses" subtitle="Cihazın Türkçe konuşma motoru">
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
        <Segmented
          options={PITCHES.map((p) => ({ id: p.id, label: p.label }))}
          value={PITCHES.some((p) => p.id === currentPitch) ? currentPitch : '0.98'}
          onChange={(id) => {
            const p = PITCHES.find((x) => x.id === id);
            if (p) onChangePrefs({ pitch: p.value });
          }}
        />
        <Text style={styles.hint}>
          Kulaklıkla “biraz konuşalım” diyerek sohbeti aç. Her yanıttan sonra yeniden dinler; 60 sn sessizlikte kendiliğinden kapanır. “Tamam” veya “sohbeti kapat” mikrofon oturumunu bitirir; Yankı Bluetooth eşleşmesini kapatmaz. “Mikrofon hazırlanıyor” ile “Dinliyorum” ayrıdır; yanıt hazırlanıp okunurken mikrofon kapalıdır. Android giriş kaynağını doğrulayamazsa bunu ekranda açıkça belirtir.
        </Text>
        <Text style={styles.hint}>
          Android’de HayaiTTS öncelikli, Google yedektir. Hız ve perde motorun desteklediği ölçüde uygulanır.
        </Text>
        {Platform.OS === 'android' && nativeTtsAvailable() && engines !== null ? (
          <Text style={styles.hint}>
            {engines.filter((engine) => engine.priority < 2).length ? `Bulunan motorlar: ${engines.filter((engine) => engine.priority < 2).map((engine) => engine.label).join(', ')}.` : 'HayaiTTS veya Google TTS bulunamadı; otomatik sesli deneyim hazır değil.'}
          </Text>
        ) : null}
        {previewError ? <Text style={styles.errorHint}>{previewError}</Text> : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <SectionTitle title="Tetikleme karşılaması" icon="chatbubble-ellipses-outline" />
        <Toggle
          value={prefs.voiceGreetingEnabled}
          onChange={(value) => onChangePrefs({ voiceGreetingEnabled: value })}
          label="Mikrofon açılmadan önce kısa karşıla"
          hint="Kısa bir selamdan sonra mikrofon açılır; ekran, tanıyıcı gerçekten hazır olunca 'Dinliyorum' der."
        />
        <Text style={styles.hint}>Kısa, doğal cümleler daha çabuk duyulur. Her satıra bir cümle yaz; son kullanılan cümle art arda tekrarlanmaz.</Text>
        <TextInput
          value={greetingDraft}
          onChangeText={setGreetingDraft}
          onBlur={commitGreetingPool}
          editable={prefs.voiceGreetingEnabled}
          multiline
          textAlignVertical="top"
          placeholder="Buradayım, birlikte bakalım."
          placeholderTextColor={theme.colors.textDim}
          style={styles.textArea}
          accessibilityLabel="Sesli karşılama cümleleri"
        />
        <Text style={styles.hint}>Hitaplar (virgülle ayır). Yaklaşık her dört tetiklemede biri eklenir.</Text>
        <TextInput
          value={vocativeDraft}
          onChangeText={setVocativeDraft}
          onBlur={commitVocatives}
          editable={prefs.voiceGreetingEnabled}
          placeholder="Dostum"
          placeholderTextColor={theme.colors.textDim}
          style={styles.textInput}
          accessibilityLabel="Sesli karşılamada kullanılacak hitaplar"
        />
        <Pressable
          onPress={() => void previewGreeting()}
          disabled={!prefs.voiceGreetingEnabled || !prefs.tts || previewing === 'greeting'}
          style={[styles.previewGreeting, (!prefs.voiceGreetingEnabled || !prefs.tts) && styles.previewDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Karşılama örneğini dinle"
        >
          {previewing === 'greeting'
            ? <ActivityIndicator size="small" color={theme.colors.primary} />
            : <Ionicons name="play" size={14} color={theme.colors.primary} />}
          <Text style={styles.moreText}>Karşılamayı dene</Text>
        </Pressable>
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
          </View>
        ) : (
          <>
            <Row
              title="Otomatik (önerilen)"
              subtitle="Önce HayaiTTS, ardından Google Türkçe sesi denenir"
              selected={prefs.naturalVoice || !prefs.voiceId || !voices.some((voice) => voice.id === prefs.voiceId)}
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
                  v.engineLabel || (v.gender !== 'bilinmiyor' ? v.gender : 'Türkçe'),
                  /enhanced|high/i.test(v.quality || '') ? 'yüksek kalite' : null,
                  v.networkStatus === 'local' ? 'motor: yerel' : v.networkStatus === 'network' ? 'motor: ağ gerekli' : 'ağ durumu bilinmiyor',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                selected={!prefs.naturalVoice && prefs.voiceId === v.id}
                previewing={previewing === v.id}
                onPress={() => select(v.id)}
                onPreview={() => preview(v.id)}
                badge={v.networkStatus === 'network' ? 'ağ' : undefined}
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
        {Platform.OS === 'android' ? (
          <Pressable onPress={() => openTtsInstallScreen()} style={styles.moreBtn} accessibilityRole="button" accessibilityLabel="Android konuşma motoru ayarlarını aç">
            <Text style={styles.moreText}>Android konuşma motoru ayarları</Text>
            <Ionicons name="settings-outline" size={13} color={theme.colors.primary} />
          </Pressable>
        ) : null}
      </Card>

      <Text style={styles.footnote}>
        Android’de HayaiTTS öncelikli, Google yedektir. İkisi de yoksa otomatik sesli deneyim hazır değildir. Türkçe ses paketi cihaza bağlıdır; bazı sesler internet kullanabilir. Hayai ayrıca kurulur.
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
  textArea: {
    minHeight: 86,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    color: theme.colors.text,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
    lineHeight: 18,
  },
  textInput: {
    minHeight: 42,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
    color: theme.colors.text,
    paddingHorizontal: 10,
    fontSize: 13,
  },
  previewGreeting: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderRadius: theme.radii.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.background,
  },
  previewDisabled: { opacity: 0.45 },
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
