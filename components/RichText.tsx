/**
 * Yankı — hafif zengin metin
 * **kalın**, *italik*, `kod`, ```kod bloğu```, - madde, 1. liste, başlık, link.
 * Ağır markdown kütüphanesi yok; sesli asistanda okunabilirlik odaklı.
 */
import React from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { theme } from '../lib/theme';
import { safeWebUrl } from '../lib/safe-link';

type Block =
  | { type: 'p'; text: string }
  | { type: 'h'; text: string; level: number }
  | { type: 'li'; text: string; marker: string }
  | { type: 'code'; text: string };

function parse(text: string): Block[] {
  const lines = text.replace(/\r/g, '').split('\n');
  const blocks: Block[] = [];
  let code: string[] | null = null;

  for (const raw of lines) {
    const line = raw.trimEnd();
    if (line.trim().startsWith('```')) {
      if (code) {
        blocks.push({ type: 'code', text: code.join('\n') });
        code = null;
      } else {
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(raw);
      continue;
    }
    if (!line.trim()) continue;

    const heading = line.match(/^(#{1,4})\s+(.*)$/);
    if (heading) {
      blocks.push({ type: 'h', level: heading[1].length, text: heading[2] });
      continue;
    }
    const bullet = line.match(/^\s*[-•*]\s+(.*)$/);
    if (bullet) {
      blocks.push({ type: 'li', marker: '•', text: bullet[1] });
      continue;
    }
    const numbered = line.match(/^\s*(\d{1,2})[.)]\s+(.*)$/);
    if (numbered) {
      blocks.push({ type: 'li', marker: `${numbered[1]}.`, text: numbered[2] });
      continue;
    }
    blocks.push({ type: 'p', text: line.trim() });
  }
  if (code?.length) blocks.push({ type: 'code', text: code.join('\n') });
  return blocks;
}

function inline(text: string, baseStyle: any, keyPrefix: string): React.ReactNode[] {
  const nodes: React.ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\*[^*\n]+\*|\[[^\]]+\]\([^)]+\)|https?:\/\/[^\s]+)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) nodes.push(<Text key={`${keyPrefix}-t${i++}`} style={baseStyle}>{text.slice(last, m.index)}</Text>);
    const token = m[0];
    if (token.startsWith('**') || token.startsWith('__')) {
      nodes.push(<Text key={`${keyPrefix}-b${i++}`} style={[baseStyle, styles.bold]}>{token.slice(2, -2)}</Text>);
    } else if (token.startsWith('`')) {
      nodes.push(<Text key={`${keyPrefix}-c${i++}`} style={[baseStyle, styles.code]}>{token.slice(1, -1)}</Text>);
    } else if (token.startsWith('[')) {
      const mm = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      const url = mm ? safeWebUrl(mm[2]) : null;
      if (mm && url) {
        nodes.push(
          <Text key={`${keyPrefix}-l${i++}`} style={[baseStyle, styles.link]} onPress={() => Linking.openURL(url).catch(() => {})}>
            {mm[1]}
          </Text>
        );
      } else {
        nodes.push(<Text key={`${keyPrefix}-l${i++}`} style={baseStyle}>{token}</Text>);
      }
    } else if (token.startsWith('http')) {
      const original = token.replace(/[).,]+$/, '');
      const url = safeWebUrl(original);
      if (!url) {
        nodes.push(<Text key={`${keyPrefix}-u${i++}`} style={baseStyle}>{token}</Text>);
      } else nodes.push(
        <Text key={`${keyPrefix}-u${i++}`} style={[baseStyle, styles.link]} onPress={() => Linking.openURL(url).catch(() => {})}>
          {url.replace(/^https?:\/\//, '')}
        </Text>
      );
    } else {
      nodes.push(<Text key={`${keyPrefix}-i${i++}`} style={[baseStyle, styles.italic]}>{token.slice(1, -1)}</Text>);
    }
    last = m.index + token.length;
  }
  if (last < text.length) nodes.push(<Text key={`${keyPrefix}-t${i++}`} style={baseStyle}>{text.slice(last)}</Text>);
  return nodes;
}

export function RichText({ text, tone = 'default' }: { text: string; tone?: 'default' | 'inverse' }) {
  const blocks = React.useMemo(() => parse(text), [text]);
  const base = tone === 'inverse' ? styles.inverse : styles.text;

  return (
    <View style={styles.wrap}>
      {blocks.map((b, idx) => {
        if (b.type === 'h') {
          const style = b.level <= 2 ? styles.h2 : styles.h3;
          return (
            <Text key={idx} style={[style, tone === 'inverse' && styles.inverse, idx > 0 && { marginTop: 6 }]}>
              {b.text}
            </Text>
          );
        }
        if (b.type === 'code') {
          return (
            <View key={idx} style={styles.codeBlock}>
              <Text style={styles.codeText}>{b.text}</Text>
            </View>
          );
        }
        if (b.type === 'li') {
          return (
            <View key={idx} style={styles.liRow}>
              <Text style={[base, styles.marker, tone === 'inverse' && styles.inverse]}>{b.marker}</Text>
              <Text style={[base, styles.liText]}>{inline(b.text, base, `li${idx}`)}</Text>
            </View>
          );
        }
        return (
          <Text key={idx} style={base}>
            {inline(b.text, base, `p${idx}`)}
          </Text>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 7 },
  text: { ...theme.type.body, color: theme.colors.text },
  inverse: { color: theme.colors.textOnPrimary },
  bold: { fontFamily: theme.fonts.bold },
  italic: { fontStyle: 'italic' },
  code: {
    fontFamily: 'monospace',
    fontSize: 13,
    backgroundColor: 'rgba(255,255,255,0.09)',
    color: theme.colors.primaryLight,
  },
  link: { color: theme.colors.primaryLight, textDecorationLine: 'underline' },
  h2: { ...theme.type.h3, color: theme.colors.text },
  h3: { ...theme.type.label, color: theme.colors.text, fontSize: 14.5 },
  liRow: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  marker: { color: theme.colors.primary, fontFamily: theme.fonts.bold, minWidth: 12 },
  liText: { flex: 1 },
  codeBlock: {
    backgroundColor: 'rgba(0,0,0,0.35)',
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radii.sm,
    padding: 10,
  },
  codeText: { fontFamily: 'monospace', fontSize: 12, lineHeight: 18, color: theme.colors.textWarm },
});
