import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../lib/theme';
import { getTelegramConfig, saveTelegramConfig, testTelegramConnection } from '../lib/telegram';
import { Card, Toggle } from './ui/kit';

export function TelegramSettings({ onConnected }: { onConnected?: () => void }) {
  const [token, setToken] = useState('');
  const [chatId, setChatId] = useState('');
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    (async () => {
      const c = await getTelegramConfig();
      setToken(c.botToken);
      setChatId(c.chatId);
      setEnabled(c.enabled);
    })();
  }, []);

  const handleSave = async () => {
    if (!token.trim() || !chatId.trim()) {
      Alert.alert('Eksik', 'Bot token ve chat ID gerekli.');
      return;
    }
    setLoading(true);
    try {
      const saved = await saveTelegramConfig({
        botToken: token.trim(),
        chatId: chatId.trim(),
        enabled,
      });
      if (!saved) {
        // SecureStore yazamadıysa "kaydedildi" demek yalan olur:
        // token bir sonraki açılışta yok olurdu.
        Alert.alert(
          'Kaydedilemedi',
          'Güvenli depoya yazılamadı. Cihaz kilidi (PIN/parmak izi) açık mı? Tekrar dene.'
        );
        return;
      }
      Alert.alert('Kaydedildi', 'Telegram entegrasyonu güncellendi.');
      onConnected?.();
    } catch (e: any) {
      Alert.alert('Hata', e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleTest = async () => {
    if (!token.trim() || !chatId.trim()) {
      Alert.alert('Eksik', 'Token ve chat ID gir.');
      return;
    }
    setTesting(true);
    try {
      const botName = await testTelegramConnection(token.trim(), chatId.trim());
      Alert.alert('Başarılı', `@${botName} çalışıyor, test mesajı gönderildi.`);
    } catch (e: any) {
      Alert.alert('Test başarısız', e.message);
    } finally {
      setTesting(false);
    }
  };

  const help = () => {
    Alert.alert(
      'Telegram bot kurulumu',
      '1) @BotFather → /newbot → token al\n2) Botuna bir mesaj at\n3) api.telegram.org/bot<TOKEN>/getUpdates → chat id bul\n4) Token + chat id gir → Kaydet → Test',
      [{ text: 'Anladım' }]
    );
  };

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.header}>
        <View style={styles.icon}>
          <Ionicons name="paper-plane" size={15} color={theme.colors.primary} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Telegram botu</Text>
          <Text style={styles.sub}>{enabled ? 'aktif · yanıtlar oraya gider' : 'kapalı'}</Text>
        </View>
        <Pressable onPress={help} style={styles.help} accessibilityLabel="Yardım">
          <Text style={styles.helpText}>?</Text>
        </Pressable>
        <View style={[styles.dot, { backgroundColor: enabled ? theme.colors.primary : theme.colors.textDim }]} />
      </View>

      <View style={styles.inputWrap}>
        <Ionicons name="key-outline" size={14} color={theme.colors.textDim} />
        <TextInput
          value={token}
          onChangeText={setToken}
          placeholder="Bot token (123:ABC…)"
          placeholderTextColor={theme.colors.textDim}
          style={styles.input}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
        />
      </View>
      <View style={styles.inputWrap}>
        <Ionicons name="person-outline" size={14} color={theme.colors.textDim} />
        <TextInput
          value={chatId}
          onChangeText={setChatId}
          placeholder="Chat ID (123456789)"
          placeholderTextColor={theme.colors.textDim}
          style={styles.input}
          keyboardType="numeric"
        />
      </View>

      <Toggle
        value={enabled}
        onChange={setEnabled}
        label="Yanıtları Telegram’a gönder"
        hint="Hatırlatıcılar ve Yankı cevapları da düşer"
      />

      <View style={styles.btnRow}>
        <Pressable onPress={handleSave} disabled={loading} style={[styles.save, loading && { opacity: 0.6 }]}>
          {loading ? (
            <ActivityIndicator size="small" color={theme.colors.textOnPrimary} />
          ) : (
            <>
              <Ionicons name="save-outline" size={14} color={theme.colors.textOnPrimary} />
              <Text style={styles.saveText}>Kaydet</Text>
            </>
          )}
        </Pressable>
        <Pressable onPress={handleTest} disabled={testing} style={[styles.test, testing && { opacity: 0.6 }]}>
          {testing ? (
            <ActivityIndicator size="small" color={theme.colors.primary} />
          ) : (
            <>
              <Ionicons name="send" size={14} color={theme.colors.primary} />
              <Text style={styles.testText}>Test gönder</Text>
            </>
          )}
        </Pressable>
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 9 },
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
  help: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  helpText: { fontSize: 11, fontFamily: theme.fonts.bold, color: theme.colors.textMuted },
  dot: { width: 7, height: 7, borderRadius: 4 },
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
  btnRow: { flexDirection: 'row', gap: 8 },
  save: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.primary,
  },
  saveText: { ...theme.type.label, fontSize: 12.5, color: theme.colors.textOnPrimary },
  test: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: theme.radii.md,
    backgroundColor: theme.colors.background,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.35)',
  },
  testText: { ...theme.type.label, fontSize: 12.5, color: theme.colors.primary },
});
