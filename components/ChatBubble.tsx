import { safeWebUrl } from '../lib/safe-link';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Clipboard from 'expo-clipboard';
import { theme } from '../lib/theme';
import { Message } from '../lib/types';
import { RichText } from './RichText';
import { useToast } from './ui/Toast';

type Props = {
  message: Message;
  onSpeak?: (text: string, research?: boolean) => void;
  onExpand?: (message: Message) => void;
};

export function ChatBubble({ message, onSpeak, onExpand }: Props) {
  const isUser = message.role === 'user';
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const appear = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(appear, {
      toValue: 1,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [appear]);

  const time = new Date(message.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
  const observerSource = message.observerContext?.sourceUrl ? safeWebUrl(message.observerContext.sourceUrl) : null;
  const researchSources = (message.researchContext?.sources ?? []).flatMap((candidate) => {
    const url = safeWebUrl(candidate);
    return url ? [url] : [];
  }).slice(0, 6);

  const copy = async () => {
    await Clipboard.setStringAsync(message.content);
    setCopied(true);
    toast('Panoya kopyalandı', 'success');
    setTimeout(() => setCopied(false), 1600);
  };

  if (isUser) {
    return (
      <Animated.View style={[styles.row, styles.rowUser, { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] }]}>
        <View style={styles.userCol}>
          <LinearGradient
            colors={[...theme.gradients.teal]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.userBubble}
          >
            <Text style={styles.userText} selectable>{message.content}</Text>
          </LinearGradient>
          <Text style={styles.userTime}>{time}</Text>
        </View>
      </Animated.View>
    );
  }

  return (
    <Animated.View
      style={[
        styles.row,
        { opacity: appear, transform: [{ translateY: appear.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] },
      ]}
    >
      <View style={[styles.avatar, message.isError && styles.avatarError]}>
        <LinearGradient
          colors={message.isError ? ['#3A2222', '#2A1818'] : [...theme.gradients.teal]}
          style={StyleSheet.absoluteFill}
        />
        <Ionicons
          name={message.isError ? 'alert' : 'radio'}
          size={14}
          color={message.isError ? theme.colors.error : theme.colors.textOnPrimary}
        />
      </View>

      <View style={styles.assistantCol}>
        <View style={styles.metaRow}>
          <Text style={styles.author}>Yankı</Text>
          {message.routeLabel ? (
            <View style={styles.routePill}>
              <Text style={styles.routeText}>{message.routeLabel}</Text>
            </View>
          ) : null}
          {message.model && message.model !== 'auto' ? <Text style={styles.metaText}>{message.model === 'local' ? 'Yerel' : message.model}</Text> : null}
          <Text style={styles.metaText}>{time}</Text>
        </View>

        <View style={[styles.assistantBody, message.isError && styles.assistantBodyError]}>
          {message.content ? <RichText text={message.content} /> : null}
          {message.streaming ? <StreamCursor hasText={!!message.content} /> : null}
        </View>

        {observerSource ? (
          <View style={styles.researchSources}>
            <Text style={styles.researchSourceLabel}>Gözlemci kaynağı · bağımsız doğrulanmadı</Text>
            <Pressable onPress={() => Linking.openURL(observerSource).catch(() => {})} accessibilityRole="link" accessibilityLabel="Gözlemci kaynağını aç">
              <Text numberOfLines={1} style={styles.researchSourceLink}>{observerSource.replace(/^https?:\/\//, '')}</Text>
            </Pressable>
          </View>
        ) : null}
        {researchSources.length > 0 ? (
          <View style={styles.researchSources}>
            <Text style={styles.researchSourceLabel}>Kaynak bağlantıları · bağımsız doğrulanmadı</Text>
            {researchSources.map((url, index) => (
              <Pressable key={`${url}-${index}`} onPress={() => Linking.openURL(url).catch(() => {})} accessibilityRole="link" accessibilityLabel={`Araştırma kaynağını aç: ${url}`}>
                <Text numberOfLines={1} style={styles.researchSourceLink}>{url.replace(/^https?:\/\//, '')}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}

        {!message.streaming && !message.isError ? (
          <View style={styles.actions}>
            <Action icon={copied ? 'checkmark' : 'copy-outline'} label={copied ? 'Kopyalandı' : 'Kopyala'} onPress={copy} />
            {onSpeak ? <Action icon="volume-medium-outline" label="Dinle" onPress={() => onSpeak(message.content, !!message.researchContext || message.model === 'web')} /> : null}
            {message.expandable && onExpand ? (
              <Action icon="chevron-down-circle-outline" label="Detaylandır" onPress={() => onExpand(message)} accent />
            ) : null}
          </View>
        ) : null}
      </View>
    </Animated.View>
  );
}

function StreamCursor({ hasText }: { hasText: boolean }) {
  const blink = useRef(new Animated.Value(0.2)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 1, duration: 520, useNativeDriver: true }),
        Animated.timing(blink, { toValue: 0.2, duration: 520, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [blink]);
  return (
    <View style={styles.cursorRow}>
      {!hasText ? <Text style={styles.cursorHint}>İsteğini değerlendiriyorum…</Text> : null}
      <Animated.View style={[styles.cursor, { opacity: blink }]} />
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
  accent,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
  accent?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.action, accent && styles.actionAccent, pressed && { opacity: 0.6 }]}
    >
      <Ionicons name={icon} size={12} color={accent ? theme.colors.primary : theme.colors.textDim} />
      <Text style={[styles.actionText, accent && { color: theme.colors.primary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 5, gap: 10 },
  rowUser: { justifyContent: 'flex-end' },
  userCol: { alignItems: 'flex-end', maxWidth: '84%', gap: 4 },
  userBubble: {
    paddingHorizontal: 15,
    paddingVertical: 11,
    borderRadius: 20,
    borderBottomRightRadius: 6,
    ...theme.shadow.soft,
  },
  userText: { ...theme.type.body, color: theme.colors.textOnPrimary, fontFamily: theme.fonts.medium },
  userTime: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, marginRight: 4 },
  avatar: {
    width: 30,
    height: 30,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.35)',
    marginTop: 2,
  },
  avatarError: { borderColor: 'rgba(242,109,109,0.4)' },
  assistantCol: { flex: 1, gap: 5 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 7, flexWrap: 'wrap' },
  author: { ...theme.type.label, color: theme.colors.textWarm, fontSize: 12.5 },
  routePill: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.22)',
  },
  routeText: { fontSize: 9.5, fontFamily: theme.fonts.bold, color: theme.colors.primary, letterSpacing: 0.3 },
  metaText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim },
  assistantBody: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: 18,
    borderTopLeftRadius: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  assistantBodyError: {
    backgroundColor: theme.colors.dangerSoft,
    borderColor: 'rgba(242,109,109,0.35)',
  },
  researchSources: { gap: 4, paddingHorizontal: 3, paddingVertical: 2 },
  researchSourceLabel: { ...theme.type.caption, fontSize: 9.5, color: theme.colors.textDim },
  researchSourceLink: { ...theme.type.caption, fontSize: 10, color: theme.colors.primaryLight, textDecorationLine: 'underline' },
  actions: { flexDirection: 'row', gap: 8, paddingLeft: 2, flexWrap: 'wrap' },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  actionAccent: { backgroundColor: theme.colors.primaryGlow },
  actionText: { fontSize: 10.5, fontFamily: theme.fonts.semibold, color: theme.colors.textDim },
  cursorRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  cursor: { width: 7, height: 15, borderRadius: 2, backgroundColor: theme.colors.primary },
  cursorHint: { ...theme.type.caption, color: theme.colors.textDim, fontStyle: 'italic' },
});
