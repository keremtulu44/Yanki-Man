import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../../lib/theme';
import { Sheet } from '../ui/Sheet';
import { Segmented } from '../ui/kit';
import { DeliveryMode, Routine } from '../../lib/types';
import { isWeatherRoutine, nextRoutineOccurrence } from '../../lib/routine-command';

const TIMES = ['08:00', '12:00', '17:00', '20:00', '22:00'];
const INTERVALS = [30, 60, 180, 360];
const ACTION_LABELS: Record<string, string> = {
  notify: 'Bildirim',
  speak: 'Sesli oku',
  summary: 'Özet çıkar',
};

export function RoutineSheet({
  visible,
  onClose,
  onCreate,
}: {
  visible: boolean;
  onClose: () => void;
  onCreate: (routine: Routine) => Promise<void> | void;
}) {
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] = useState<'time' | 'interval'>('time');
  const [time, setTime] = useState('');
  const [intervalMinutes, setIntervalMinutes] = useState<number | null>(null);
  const [action, setAction] = useState<'notify' | 'speak' | 'summary'>('notify');
  const [delivery, setDelivery] = useState<DeliveryMode>('notification');
  const [content, setContent] = useState('');
  const [includePersonalContext, setIncludePersonalContext] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    if (!visible) {
      setName('');
      setContent('');
      setIncludePersonalContext(false);
      setAction('notify');
      setDelivery('notification');
      setTriggerType('time');
      setTime('');
      setIntervalMinutes(null);
      setSaving(false);
      setSaveError('');
    }
  }, [visible]);

  const timeValid = /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  const weather = isWeatherRoutine(`${name} ${content}`);
  const canSave = name.trim().length > 1 && !saving && (triggerType === 'time' ? timeValid : intervalMinutes !== null) && (action !== 'summary' || includePersonalContext || weather) && (!weather || action === 'summary');

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setSaveError('');
    const now = Date.now();
    const trigger =
      triggerType === 'time'
        ? { type: 'time' as const, time }
        : { type: 'interval' as const, intervalMinutes: intervalMinutes ?? 0 };
    const nextRun =
      triggerType === 'time'
        ? nextRoutineOccurrence(time, now)
        : now + (intervalMinutes ?? 0) * 60 * 1000;

    const routine: Routine = {
      id: `rt-${now.toString(36)}${Math.random().toString(36).slice(2, 4)}`,
      name: name.trim(),
      description:
        content.trim() ||
        (action === 'summary' ? (weather ? name.trim() : 'Sohbet ve hafızadan özet') : triggerType === 'time' ? `Her gün ${time}` : `${intervalMinutes} dakikada bir`),
      icon: 'sparkles',
      trigger,
      actions: [{ type: action, content: content.trim() || undefined, ...(action === 'summary' && includePersonalContext && !weather ? { includePersonalContext: true } : {}) }],
      enabled: true,
      delivery,
      lastRun: null,
      nextRun,
      runCount: 0,
      createdAt: now,
    };
    try {
      await onCreate(routine);
      onClose();
    } catch {
      setSaveError('Rutin kaydedilemedi. Lütfen tekrar dene.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Yeni rutin" subtitle="Yankı belirli zamanda kendi kendine çalışır">
      <View style={styles.field}>
        <Text style={styles.label}>Rutin adı</Text>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder="Örn. Akşam brifingi"
          placeholderTextColor={theme.colors.textDim}
          style={styles.input}
          maxLength={40}
        />
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Ne zaman?</Text>
        <Segmented
          options={[
            { id: 'time', label: 'Belirli saat' },
            { id: 'interval', label: 'Aralık' },
          ]}
          value={triggerType}
          onChange={setTriggerType}
        />
        {triggerType === 'time' ? (
          <View style={styles.chips}>
            {TIMES.map((t) => (
              <Pressable
                key={t}
                onPress={() => setTime(t)}
                style={[styles.chip, time === t && styles.chipActive]}
              >
                <Text style={[styles.chipText, time === t && styles.chipTextActive]}>{t}</Text>
              </Pressable>
            ))}
            <TextInput
              value={time}
              onChangeText={setTime}
              placeholder="SS:DD"
              placeholderTextColor={theme.colors.textDim}
              style={[styles.input, styles.timeInput]}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
            />
            <Text style={styles.note}>Kesin çalışma saati seçilmeden rutin kaydedilmez.</Text>
          </View>
        ) : (
          <View style={styles.chips}>
            {INTERVALS.map((m) => (
              <Pressable
                key={m}
                onPress={() => setIntervalMinutes(m)}
                style={[styles.chip, intervalMinutes === m && styles.chipActive]}
              >
                <Text style={[styles.chipText, intervalMinutes === m && styles.chipTextActive]}>
                  {m < 60 ? `${m} dk` : `${m / 60} saat`}
                </Text>
              </Pressable>
            ))}
          </View>
        )}
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Teslim</Text>
        <Segmented options={[{ id: 'notification', label: 'Bildirim' }, { id: 'headphone_voice', label: 'Kulaklıkta sesli' }]} value={delivery} onChange={(value) => { setDelivery(value); if (value === 'notification' && action === 'speak') setAction('notify'); if (value === 'headphone_voice' && action === 'notify') setAction('speak'); }} />
        <Text style={styles.note}>Sesli teslimde kulaklık doğrulanamazsa bildirim yedeği kullanılır; hoparlöre düşmez.</Text>
      </View>

      <View style={styles.field}>
        <Text style={styles.label}>Ne yapsın?</Text>
        <View style={styles.chips}>
          {(['notify', 'speak', 'summary'] as const).map((a) => (
            <Pressable key={a} onPress={() => { setAction(a); if (a === 'speak') setDelivery('headphone_voice'); if (a === 'notify') setDelivery('notification'); }} style={[styles.chip, action === a && styles.chipActive]}>
              <Text style={[styles.chipText, action === a && styles.chipTextActive]}>{ACTION_LABELS[a]}</Text>
            </Pressable>
          ))}
        </View>
        {action === 'summary' && !weather && (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: includePersonalContext }} onPress={() => setIncludePersonalContext(!includePersonalContext)} style={[styles.chip, includePersonalContext && styles.chipActive]}>
            <Text style={styles.chipText}>{includePersonalContext ? '☑' : '☐'} Bu rutin çalıştığında son sohbetlerim ve hafızam özet için AI hizmetine gönderilsin.</Text>
          </Pressable>
        )}
        {weather && action !== 'summary' && <Text style={styles.note}>Hava/kıyafet rutini için “Özet çıkar” eylemini seç.</Text>}
        {action === 'summary' && weather && <Text style={styles.note}>Ayarlar → Hava rutini bölümünden sabit şehir seç. Kaynak ve zaman doğrulanmadan özet üretilmez; kişisel sohbet veya hafıza gönderilmez.</Text>}
        <TextInput
          value={content}
          onChangeText={setContent}
          placeholder={action === 'summary' ? 'Özet konusu (opsiyonel)' : 'Mesaj / not (opsiyonel)'}
          placeholderTextColor={theme.colors.textDim}
          style={[styles.input, styles.multiline]}
          multiline
          maxLength={200}
        />
      </View>

      {!!saveError && <Text accessibilityRole="alert" style={styles.note}>{saveError}</Text>}
      <Pressable onPress={save} disabled={!canSave} style={[styles.save, !canSave && { opacity: 0.45 }]}>
        <LinearGradient colors={[...theme.gradients.teal]} style={styles.saveGradient}>
          <Text style={styles.saveText}>{saving ? 'Kaydediliyor…' : 'Rutini oluştur'}</Text>
        </LinearGradient>
      </Pressable>
      <Text style={styles.note}>
        Not: Rutinler uygulama açıkken çalışır. Android’de uygulama kapalıyken zamanlanmış bildirimler için hatırlatıcı kullan.
      </Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  label: { ...theme.type.label, color: theme.colors.textMuted, fontSize: 11.5 },
  input: {
    ...theme.type.bodySm,
    color: theme.colors.text,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 44,
  },
  multiline: { minHeight: 64, textAlignVertical: 'top' },
  timeInput: { width: 78, textAlign: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipActive: { backgroundColor: theme.colors.primaryGlow, borderColor: 'rgba(53,224,191,0.45)' },
  chipText: { ...theme.type.label, fontSize: 11.5, color: theme.colors.textMuted },
  chipTextActive: { color: theme.colors.primary },
  save: { borderRadius: theme.radii.md, overflow: 'hidden', marginTop: 4 },
  saveGradient: { alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  saveText: { ...theme.type.label, fontSize: 14, color: theme.colors.textOnPrimary },
  note: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 15 },
});
