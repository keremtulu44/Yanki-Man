import { Stack, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';

import { theme } from '../lib/theme';
import { ToastProvider } from '../components/ui/Toast';
import { useAppFonts } from '../lib/fonts';
import { warmUpTTS } from '../lib/tts';

// Native splash'ı biz kapatana kadar açık tut. İkon fontu + Manrope yüklenmeden
// uygulamayı çizmiyoruz; aksi halde ilk saniyelerde boş kutular görülüyordu.
SplashScreen.preventAutoHideAsync().catch(() => {});

export default function RootLayout() {
  const { loaded, error } = useAppFonts();
  const [timedOut, setTimedOut] = useState(false);
  const [ready, setReady] = useState(false);
  const handledNotification = useRef(false);

  // Font yüklenemezse (veya 3 sn içinde gelmezse) uygulamayı sistem yazı tipiyle aç.
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 3000);
    return () => clearTimeout(t);
  }, []);

  const fontsReady = loaded || !!error || timedOut;

  useEffect(() => {
    if (!fontsReady || ready) return;
    setReady(true);
    SplashScreen.hideAsync().catch(() => {});
    // Ses motorunu erkenden bağla: ilk "dinle" dokunuşunda ANR/gecikme olmasın.
    warmUpTTS().catch(() => {});
    // Motor sessizce hazırlanırken hiçbir şey söylenmez.
    Speech.isSpeakingAsync().catch(() => {});
  }, [fontsReady, ready]);

  // Bildirime dokununca ilgili ekran (uygulama kapalı/açık iki durumda da).
  useEffect(() => {
    let sub: Notifications.Subscription | null = null;
    (async () => {
      try {
        const last = await Notifications.getLastNotificationResponseAsync();
        if (last && !handledNotification.current) {
          handledNotification.current = true;
          routeFromNotification(last.notification.request.content.data as any);
        }
        sub = Notifications.addNotificationResponseReceivedListener((response) => {
          routeFromNotification(response.notification.request.content.data as any);
        });
      } catch {}
    })();
    return () => sub?.remove();
  }, []);

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.background }}>
      <SafeAreaProvider>
        <StatusBar style="light" backgroundColor={theme.colors.background} />
        <ToastProvider>
          {!ready ? (
            <View style={styles.boot}>
              <ActivityIndicator color={theme.colors.primary} />
            </View>
          ) : (
            <Stack
              screenOptions={{
                headerShown: false,
                contentStyle: { backgroundColor: theme.colors.background },
                animation: 'fade',
              }}
            >
              <Stack.Screen name="index" />
            </Stack>
          )}
        </ToastProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/** Bildirim verisindeki `url`'e (yanki://reminders) göre ekran açar. */
function routeFromNotification(data: any) {
  const url = typeof data?.url === 'string' ? data.url : '';
  try {
    if (url.endsWith('reminders')) router.navigate('/' as never);
  } catch {}
}

const styles = StyleSheet.create({
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background },
});
