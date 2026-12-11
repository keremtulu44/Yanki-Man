import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Card } from './ui/kit';
import { notificationsVisible, requestNotificationPermissions } from '../lib/reminders';
import { openAppSettings } from '../lib/permissions';

const QUICK = [
  { label: '10 dk sonra', value: '10 dakika sonra' },
  { label: '1 saat sonra', value: '1 saat sonra' },
  { label: 'Yarın 09:00', value: 'yarın 09:00' },
  { label: 'Bugün 18:00', value: 'bugün 18:00' },
];

export function ReminderInput({
  onNaturalCreate,
}: {
  onCreate?: (text: string, dueAt: number) => void;
  onNaturalCreate: (input: string) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [timeText, setTimeText] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (combined: string) => {
    if (!combined.trim()) {
      Alert.alert('Eksik', 'Ne hatırlatılacağını yaz.');
      return;
    }
    setBusy(true);
    try {
      // Bildirim izni yoksa hatırlatıcı kurulur ama GÖRÜNMEZ — bunu önceden söyle.
      const visible = await notificationsVisible();
      if (!visible) {
        const granted = await requestNotificationPermissions();
        if (!granted) {
          Alert.alert(
            'Bildirim kapalı',
            'Hatırlatıcı kaydedilir ama bildirim görünmez. İzin vermek için sistem ayarlarını aç.',
            [
              { text: 'Vazgeç', style: 'cancel' },
              { text: 'Ayarları aç', onPress: () => openAppSettings() },
            ]
          );
        }
      }
      const ok = await onNaturalCreate(combined);
      if (ok) {
        setText('');
        setTimeText('');
      } else {
        Alert.alert('Zamanı çözemedim', 'Örnek: “yarın 14:30 doktor” veya “10 dakika sonra çay”.');
      }
    } catch (error) {
      Alert.alert(
        'Hatırlatıcı kaydedilemedi',
        error instanceof Error ? error.message : 'Depolama veya bildirim kurulumu başarısız oldu. Tekrar dene.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.titleRow}>
        <View style={styles.icon}>
          <Ionicons name="alarm" size={15} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Yeni hatırlatıcı</Text>
          <Text style={styles.sub}>Doğal dille yaz, Yankı zamanı anlar</Text>
        </View>
      </View>

      <View style={styles.inputs}>
        <View style={styles.inputWrap}>
          <Ionicons name="create-outline" size={14} color={theme.colors.textDim} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Ne hatırlatayım? örn. ilaç al"
            placeholderTextColor={theme.colors.textDim}
            style={styles.input}
            returnKeyType="next"
            maxLength={140}
          />
        </View>
        <View style={styles.inputWrap}>
          <Ionicons name="time-outline" size={14} color={theme.colors.primary} />
          <TextInput
            value={timeText}
            onChangeText={setTimeText}
            placeholder="Ne zaman? örn. yarın 09:00"
            placeholderTextColor={theme.colors.textDim}
            style={styles.input}
            onSubmitEditing={() => submit(`${timeText} ${text}`.trim())}
            returnKeyType="done"
            maxLength={60}
          />
        </View>
      </View>

      <View style={styles.chips}>
        {QUICK.map((c) => (
          <Pressable
            key={c.label}
            onPress={() => submit(`${c.value} ${text}`.trim())}
            style={styles.chip}
            accessibilityRole="button"
          >
            <Text style={styles.chipText}>{c.label}</Text>
          </Pressable>
        ))}
        <Pressable
          onPress={() => submit(`${timeText} ${text}`.trim())}
          disabled={busy}
          style={[styles.add, busy && { opacity: 0.5 }]}
          accessibilityLabel="Hatırlatıcı ekle"
        >
          <Ionicons name="add" size={18} color={theme.colors.textOnPrimary} />
        </Pressable>
      </View>

      <Text style={styles.hint}>💡 Sesli: “Yarın 14:30 toplantıyı hatırlat” de — kendisi kurar.</Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  title: { ...theme.type.h3, fontSize: 14.5, color: theme.colors.text },
  sub: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim },
  inputs: { gap: 8 },
  inputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 44,
    paddingHorizontal: 12,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  input: { flex: 1, ...theme.type.bodySm, color: theme.colors.text, paddingVertical: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, alignItems: 'center' },
  chip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: theme.radii.pill,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipText: { ...theme.type.label, fontSize: 10.5, color: theme.colors.textMuted },
  add: {
    marginLeft: 'auto',
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primary,
  },
  hint: { ...theme.type.caption, fontSize: 10, color: theme.colors.textDim, fontStyle: 'italic' },
});
