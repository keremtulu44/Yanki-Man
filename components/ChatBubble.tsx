import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { Message } from '../lib/types';
import * as Clipboard from 'expo-clipboard';

type Props = {
  message: Message;
  onSpeak?: (text: string) => void;
};

export function ChatBubble({ message, onSpeak }: Props) {
  const isUser = message.role === 'user';
  const time = new Date(message.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });

  const copy = async () => {
    await Clipboard.setStringAsync(message.content);
  };

  return (
    <View style={[styles.wrap, isUser ? styles.wrapUser : styles.wrapAssistant]}>
      <View style={[styles.bubble, isUser ? styles.bubbleUser : styles.bubbleAssistant, message.isError && styles.bubbleError]}>
        <Text style={[styles.text, isUser ? styles.textUser : styles.textAssistant]}>
          {message.content}
        </Text>
        <View style={styles.metaRow}>
          <Text style={[styles.time, isUser ? styles.timeUser : styles.timeAssistant]}>
            {time}{message.model ? ` · ${message.model}` : ''}
          </Text>
          <View style={styles.actions}>
            <Pressable onPress={copy} hitSlop={8} style={styles.iconBtn}>
              <Ionicons name="copy-outline" size={14} color={isUser ? 'rgba(255,255,255,0.7)' : theme.colors.textMuted} />
            </Pressable>
            {!isUser && onSpeak && (
              <Pressable onPress={() => onSpeak(message.content)} hitSlop={8} style={styles.iconBtn}>
                <Ionicons name="volume-high-outline" size={14} color={theme.colors.textMuted} />
              </Pressable>
            )}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingVertical: 4, flexDirection: 'row' },
  wrapUser: { justifyContent: 'flex-end' },
  wrapAssistant: { justifyContent: 'flex-start' },
  bubble: {
    maxWidth: '82%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 16,
  },
  bubbleUser: {
    backgroundColor: theme.colors.primary,
    borderBottomRightRadius: 6,
  },
  bubbleAssistant: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderBottomLeftRadius: 6,
  },
  bubbleError: {
    borderColor: theme.colors.error,
    backgroundColor: 'rgba(239,68,68,0.12)',
  },
  text: { fontSize: 15, lineHeight: 21 },
  textUser: { color: theme.colors.textOnPrimary },
  textAssistant: { color: theme.colors.text },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6, gap: 12 },
  time: { fontSize: 11, fontWeight: '500' },
  timeUser: { color: 'rgba(15,30,28,0.65)' },
  timeAssistant: { color: theme.colors.textDim },
  actions: { flexDirection: 'row', gap: 8 },
  iconBtn: { padding: 2 },
});
