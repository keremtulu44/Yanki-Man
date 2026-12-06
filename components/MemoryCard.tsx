import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { MemoryRecord } from '../lib/types';
import { Card } from './ui/kit';

export function MemoryCard({ memory, onDelete }: { memory: MemoryRecord; onDelete: (id: string) => void }) {
  const date = new Date(memory.createdAt).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  return (
    <Card style={styles.card}>
      <View style={styles.icon}>
        <Ionicons name="bulb" size={14} color={theme.colors.primary} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={styles.text}>{memory.text}</Text>
        <Text style={styles.date}>{date}</Text>
      </View>
      <Pressable onPress={() => onDelete(memory.id)} hitSlop={8} style={styles.del} accessibilityLabel="Anıyı sil">
        <Ionicons name="close" size={13} color={theme.colors.textDim} />
      </Pressable>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', gap: 10, padding: 12, alignItems: 'flex-start' },
  icon: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  text: { ...theme.type.bodySm, fontSize: 13, color: theme.colors.text, lineHeight: 19 },
  date: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim },
  del: { padding: 4, borderRadius: 7, backgroundColor: theme.colors.background, borderWidth: 1, borderColor: theme.colors.border },
});
