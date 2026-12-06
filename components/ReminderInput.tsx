import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, Pressable, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';

type Props = {
  onCreate: (text: string, dueAt: number) => void;
  onNaturalCreate: (input: string) => Promise<boolean>;
};

const QUICK_CHIPS = [
  { label: '10 dk sonra', value: '10 dakika sonra' },
  { label: '1 saat sonra', value: '1 saat sonra' },
  { label: 'Yarın 09:00', value: 'yarın 09:00' },
  { label: 'Bugün 18:00', value: 'bugün 18:00' },
];

export function ReminderInput({ onCreate, onNaturalCreate }: Props) {
  const [text, setText] = useState('');
  const [timeText, setTimeText] = useState('');

  const handleQuickAdd = async (chipValue: string) => {
    const full = `${chipValue} ${text}`.trim() || chipValue;
    const ok = await onNaturalCreate(full);
    if (ok) {
      setText('');
      setTimeText('');
    } else {
      Alert.alert('Anlaşılmadı', `"${full}" zamanını çözemedim. Örn: "yarın 14:30 doktor"`);
    }
  };

  const handleCreate = async () => {
    if (!text.trim()) {
      Alert.alert('Eksik', 'Hatırlatma metni yaz.');
      return;
    }
    if (!timeText.trim()) {
      Alert.alert('Zaman lazım', 'Örn: "10 dakika sonra" veya "yarın 09:00" yaz.');
      return;
    }
    const combined = `${timeText} ${text}`.trim();
    const ok = await onNaturalCreate(combined);
    if (ok) {
      setText('');
      setTimeText('');
    } else {
      Alert.alert('Zaman anlaşılmadı', 'Örnek: "yarın 14:30" veya "2 saat sonra"');
    }
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.inputWrap}>
          <Ionicons name="create-outline" size={16} color={theme.colors.textDim} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Ne hatırlatayım? örn: ilaç al"
            placeholderTextColor={theme.colors.textDim}
            style={styles.input}
            returnKeyType="next"
          />
        </View>
      </View>

      <View style={styles.row}>
        <View style={[styles.inputWrap, styles.timeWrap]}>
          <Ionicons name="time-outline" size={16} color={theme.colors.primary} />
          <TextInput
            value={timeText}
            onChangeText={setTimeText}
            placeholder='Ne zaman? "10 dk sonra" veya "yarın 09:00"'
            placeholderTextColor={theme.colors.textDim}
            style={styles.input}
          />
        </View>
        <Pressable onPress={handleCreate} style={styles.addBtn}>
          <Ionicons name="add" size={20} color={theme.colors.textOnPrimary} />
        </Pressable>
      </View>

      <View style={styles.chipsRow}>
        {QUICK_CHIPS.map((c) => (
          <Pressable key={c.label} onPress={() => handleQuickAdd(c.value)} style={styles.chip}>
            <Text style={styles.chipText}>{c.label}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.hint}>💡 Sesli: "Yarın 14:30'da toplantıyı hatırlat" de — otomatik ekler.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { padding: 16, gap: 10, backgroundColor: theme.colors.backgroundWarm, borderBottomWidth: 1, borderBottomColor: theme.colors.border },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  inputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    minHeight: 44,
  },
  timeWrap: { borderColor: 'rgba(45,212,191,0.3)' },
  input: { flex: 1, fontSize: 14, color: theme.colors.text, paddingVertical: 10 },
  addBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: theme.colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  chipText: { fontSize: 12, fontWeight: '600', color: theme.colors.textMuted },
  hint: { fontSize: 11, color: theme.colors.textDim, fontStyle: 'italic', marginTop: 2 },
});
