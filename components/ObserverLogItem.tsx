import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { ObservationLog } from '../lib/types';

export function ObserverLogItem({ log }: { log: ObservationLog }) {
  const isAlert = log.changed;
  const time = new Date(log.timestamp).toLocaleString('tr-TR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <View style={[styles.row, isAlert && styles.alertRow]}>
      <View style={[styles.dot, { backgroundColor: isAlert ? 'rgba(240,180,120,0.18)' : 'rgba(255,255,255,0.05)' }]}>
        <Ionicons name={isAlert ? 'trending-up' : 'checkmark'} size={11} color={isAlert ? theme.colors.accent : theme.colors.textDim} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <View style={styles.top}>
          <Text style={styles.query} numberOfLines={1}>{log.watchQuery}</Text>
          <Text style={styles.time}>{time}</Text>
        </View>
        <Text style={[styles.summary, isAlert && { color: theme.colors.textWarm }]} numberOfLines={2}>
          {log.summary}
        </Text>
        {isAlert && log.newValue ? (
          <Text style={styles.value} numberOfLines={2}>{log.newValue.slice(0, 140)}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
    padding: 11,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  alertRow: { borderColor: 'rgba(240,180,120,0.28)', backgroundColor: 'rgba(240,180,120,0.04)' },
  dot: { width: 26, height: 26, borderRadius: 9, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  query: { ...theme.type.label, fontSize: 11.5, color: theme.colors.text, flex: 1 },
  time: { ...theme.type.caption, fontSize: 9, color: theme.colors.textDim },
  summary: { ...theme.type.bodySm, fontSize: 11.5, color: theme.colors.textMuted, lineHeight: 16 },
  value: {
    ...theme.type.caption,
    fontSize: 10,
    color: theme.colors.textDim,
    lineHeight: 14,
    backgroundColor: theme.colors.background,
    padding: 7,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
});
