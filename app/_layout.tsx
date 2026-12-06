import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { theme } from '../lib/theme';
import { requestNotificationPermissions } from '../lib/reminders';
import { ToastProvider } from '../components/ui/Toast';
import { useAppFonts } from '../lib/fonts';

export default function RootLayout() {
  const { loaded, error } = useAppFonts();
  const [timedOut, setTimedOut] = useState(false);

  // Font yüklenemezse (veya 3 sn içinde gelmezse) uygulamayı sistem yazı tipiyle aç.
  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), 3000);
    return () => clearTimeout(t);
  }, []);
  const ready = loaded || !!error || timedOut;

  useEffect(() => {
    // Bildirim izni — sessizce; kullanıcı reddederse uygulama çalışmaya devam eder
    requestNotificationPermissions().catch(() => {});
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

const styles = StyleSheet.create({
  boot: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.background },
});
