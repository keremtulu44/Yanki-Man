import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { theme } from '../lib/theme';
import { Orb } from './Orb';
import {
  requestNotifications,
  openExactAlarmSettings,
  openTtsInstallScreen,
  getNotificationStatus,
  type PermissionStatus,
} from '../lib/permissions';
import { isSpeechAvailable, ensureMicPermission } from '../lib/speech';

type Step = 0 | 1 | 2;

/**
 * İlk açılış: izinler ve ses hazırlığı.
 *
 * Android gerçekleri:
 *  • Bildirim izni (13+) bir kez sorulabilir → burada "şimdi sor" düğmesiyle.
 *  • "Tam saatin izni" (14+) AYRI bir sistem sayfasıdır; kullanıcıya neden
 *    gerektiği açıklanır, zorunlu değildir (gecikme toleransı).
 *  • Mikrofon izni konuşma tanıma modülünden istenir (ilk dinlemede de sorulur,
 *    burada önceden).
 *  • Türkçe TTS paketi yoksa indirme ekranına yönlendirilir.
 */
export function Onboarding({
  onDone,
  onVoiceSetup,
}: {
  onDone: () => void;
  onVoiceSetup: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [step, setStep] = useState<Step>(0);
  const [notif, setNotif] = useState<PermissionStatus>('undetermined');
  const [mic, setMic] = useState<'granted' | 'denied' | 'unknown'>('unknown');
  const [speechOk, setSpeechOk] = useState<boolean | null>(null);
  const [exactAsked, setExactAsked] = useState(false);

  const fade = useRef(new Animated.Value(0)).current;
  const rise = useRef(new Animated.Value(16)).current;

  useEffect(() => {
    getNotificationStatus().then(setNotif).catch(() => {});
    isSpeechAvailable().then(setSpeechOk).catch(() => setSpeechOk(false));
  }, []);

  useEffect(() => {
    fade.setValue(0);
    rise.setValue(16);
    Animated.parallel([
      Animated.timing(fade, { toValue: 1, duration: 280, useNativeDriver: true }),
      Animated.timing(rise, { toValue: 0, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
    ]).start();
  }, [step, fade, rise]);

  const askNotifications = async () => {
    const ok = await requestNotifications();
    setNotif(ok ? 'granted' : 'denied');
    return ok;
  };

  const askMic = async () => {
    const ok = await ensureMicPermission();
    setMic(ok ? 'granted' : 'denied');
    return ok;
  };

  const askExact = async () => {
    setExactAsked(true);
    await openExactAlarmSettings();
  };

  return (
    <View style={styles.root}>
      <LinearGradient colors={['#0B1513', '#080A0A', '#060707']} style={StyleSheet.absoluteFill} />
      <LinearGradient colors={[...theme.gradients.hero]} style={styles.glow} pointerEvents="none" />

      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 },
        ]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Animated.View style={{ opacity: fade, transform: [{ translateY: rise }] }}>
          <View style={styles.brandRow}>
            <Text style={styles.brand}>YANKI</Text>
            <Text style={styles.brandSub}>gece radyosu · çevrimiçi</Text>
          </View>

          {step === 0 ? (
            <>
              <View style={styles.orbWrap}>
                <Orb state="idle" size={188} />
              </View>
              <Text style={styles.title}>Kulaklığın için bir asistan</Text>
              <Text style={styles.body}>
                Yankı seninle konuşur, seni dinler, takip ettiğin şeyler değişince haber verir.
                Kurulum 30 saniye sürer; üç izin yeter.
              </Text>
              <View style={styles.featureList}>
                <Feature icon="mic-outline" text="Dokun-konuş sesli soru" />
                <Feature icon="alarm-outline" text="Hatırlatıcılar + isteğe bağlı sesli yanıt" />
                <Feature icon="scan-outline" text="Takip + değişim uyarısı" />
              </View>
              <Button label="Başla" onPress={() => setStep(1)} />
            </>
          ) : null}

          {step === 1 ? (
            <>
              <Text style={styles.kicker}>1 / 2 · İZİNLER</Text>
              <Text style={styles.title}>Bildirim ve mikrofon</Text>
              <Text style={styles.body}>
                Android 13+ bildirimleri açıkça sorar. Mikrofonu yalnızca sen dokunduğunda
                kullanırım; arka planda dinlemem.
              </Text>

              <PermissionRow
                icon="notifications-outline"
                title="Bildirimler"
                detail={
                  notif === 'granted'
                    ? 'Açık'
                    : notif === 'denied'
                    ? 'Kapalı — hatırlatıcılar görünmez'
                    : 'Hatırlatıcı ve gözlemci uyarıları için gerekli'
                }
                state={notif === 'granted' ? 'ok' : notif === 'denied' ? 'warn' : 'idle'}
                action={notif === 'granted' ? undefined : 'İzin ver'}
                onAction={askNotifications}
              />

              <PermissionRow
                icon="mic-outline"
                title="Mikrofon"
                detail={
                  mic === 'granted'
                    ? 'Açık'
                    : mic === 'denied'
                    ? 'Kapalı — sesli soru kullanılamaz'
                    : speechOk === false
                    ? 'Cihazda konuşma tanıma yok'
                    : 'Sesli soru için gerekli (yalnızca dokununca)'
                }
                state={mic === 'granted' ? 'ok' : mic === 'denied' ? 'warn' : 'idle'}
                action={mic === 'granted' ? undefined : 'İzin ver'}
                onAction={askMic}
              />

              <View style={styles.rowBtns}>
                <Secondary label="Atla" onPress={() => setStep(2)} />
                <Button label="Devam" onPress={() => setStep(2)} flex />
              </View>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <Text style={styles.kicker}>2 / 2 · SES</Text>
              <Text style={styles.title}>Ses tonunu seç</Text>
              <Text style={styles.body}>
                Yankı cihazındaki Türkçe seslerle okur. Google'ın Türkçe sesi kadın; daha tok
                bir ses istiyorsan buradan seçebilir ya da dil paketini indirebilirsin.
              </Text>

              <View style={styles.tip}>
                <Ionicons name="information-circle-outline" size={15} color={theme.colors.primary} />
                <Text style={styles.tipText}>
                  "Alarms & reminders" (tam saat) izni ayrı bir sistem sayfasındadır. Verilmezse
                  hatırlatıcı yine çalışır, uygulama kapalıyken birkaç dakika gecikebilir.
                </Text>
              </View>

              <PermissionRow
                icon="alarm-outline"
                title="Tam saat izni"
                detail={exactAsked ? 'Ayarlar’dan açtıysan tam zamanında çalışır' : 'İsteğe bağlı · dakikası dakikasına hatırlatma'}
                state={exactAsked ? 'ok' : 'idle'}
                action={exactAsked ? undefined : 'Ayarları aç'}
                onAction={askExact}
              />

              <PermissionRow
                icon="volume-medium-outline"
                title="Türkçe ses"
                detail="Ses listesi, örnek dinleme ve perde ayarı"
                state="idle"
                action="Sesleri ayarla"
                onAction={onVoiceSetup}
              />

              <PermissionRow
                icon="download-outline"
                title="Dil paketi"
                detail="Konuşma sentezi sesleri eksikse indir"
                state="idle"
                action="Sistem ayarı"
                onAction={() => openTtsInstallScreen()}
              />

              <View style={styles.rowBtns}>
                <Button label="Yankı'yı aç" onPress={onDone} flex />
              </View>
            </>
          ) : null}
        </Animated.View>
      </ScrollView>
    </View>
  );
}

function Feature({ icon, text }: { icon: keyof typeof Ionicons.glyphMap; text: string }) {
  return (
    <View style={styles.feature}>
      <View style={styles.featureIcon}>
        <Ionicons name={icon} size={14} color={theme.colors.primary} />
      </View>
      <Text style={styles.featureText}>{text}</Text>
    </View>
  );
}

function PermissionRow({
  icon,
  title,
  detail,
  state,
  action,
  onAction,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  detail: string;
  state: 'ok' | 'warn' | 'idle';
  action?: string;
  onAction?: () => void;
}) {
  const tone = state === 'ok' ? theme.colors.primary : state === 'warn' ? theme.colors.accent : theme.colors.textMuted;
  return (
    <View style={styles.permRow}>
      <View style={[styles.permIcon, { borderColor: 'rgba(53,224,191,0.22)' }]}>
        <Ionicons name={icon} size={16} color={tone} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.permTitle}>{title}</Text>
        <Text style={styles.permDetail}>{detail}</Text>
      </View>
      {action && onAction ? (
        <Pressable onPress={onAction} style={styles.permBtn} accessibilityRole="button" accessibilityLabel={action}>
          <Text style={styles.permBtnText}>{action}</Text>
        </Pressable>
      ) : (
        <Ionicons name="checkmark-circle" size={20} color={theme.colors.primary} />
      )}
    </View>
  );
}

function Button({ label, onPress, flex }: { label: string; onPress: () => void; flex?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      style={[styles.btnWrap, flex && { flex: 1 }]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <LinearGradient colors={[...theme.gradients.teal]} style={styles.btn}>
        <Text style={styles.btnText}>{label}</Text>
        <Ionicons name="arrow-forward" size={16} color={theme.colors.textOnPrimary} />
      </LinearGradient>
    </Pressable>
  );
}

function Secondary({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.secondary} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.secondaryText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  glow: { position: 'absolute', top: 0, left: 0, right: 0, height: 380 },
  content: { paddingHorizontal: 22, gap: 10 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 18 },
  brand: { ...theme.type.label, fontSize: 15, letterSpacing: 4, color: theme.colors.text },
  brandSub: { ...theme.type.caption, fontSize: 10, color: theme.colors.textMuted },
  orbWrap: { alignItems: 'center', marginVertical: 10 },
  kicker: { ...theme.type.overline, color: theme.colors.primary, letterSpacing: 1.6, marginTop: 6 },
  title: { ...theme.type.display, fontSize: 27, lineHeight: 33, color: theme.colors.text },
  body: { ...theme.type.body, color: theme.colors.textMuted, lineHeight: 22, marginBottom: 6 },
  featureList: { gap: 10, marginVertical: 14 },
  feature: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  featureIcon: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.2)',
  },
  featureText: { ...theme.type.bodySm, color: theme.colors.textWarm },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    padding: 12,
    borderRadius: theme.radii.lg,
    backgroundColor: 'rgba(255,255,255,0.035)',
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: 8,
  },
  permIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(8,10,10,0.55)',
    borderWidth: 1,
  },
  permTitle: { ...theme.type.label, fontSize: 13, color: theme.colors.text },
  permDetail: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.textDim, lineHeight: 15 },
  permBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: theme.colors.primaryGlow,
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.3)',
    minHeight: 32,
    justifyContent: 'center',
  },
  permBtnText: { ...theme.type.label, fontSize: 11, color: theme.colors.primary },
  tip: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
    padding: 11,
    borderRadius: theme.radii.md,
    backgroundColor: 'rgba(53,224,191,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(53,224,191,0.16)',
    marginTop: 6,
  },
  tipText: { ...theme.type.caption, fontSize: 10.5, color: theme.colors.primaryLight, flex: 1, lineHeight: 15 },
  rowBtns: { flexDirection: 'row', gap: 10, marginTop: 20, alignItems: 'center' },
  btnWrap: { borderRadius: 16, overflow: 'hidden' },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    paddingHorizontal: 20,
  },
  btnText: { ...theme.type.label, fontSize: 14, color: theme.colors.textOnPrimary },
  secondary: {
    height: 50,
    paddingHorizontal: 20,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  secondaryText: { ...theme.type.label, fontSize: 13, color: theme.colors.textMuted },
});
