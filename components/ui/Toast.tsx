import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../../lib/theme';

type ToastKind = 'info' | 'success' | 'error';

interface ToastState {
  id: number;
  message: string;
  kind: ToastKind;
}

const ToastContext = createContext<(message: string, kind?: ToastKind) => void>(() => {});

const ICON: Record<ToastKind, keyof typeof Ionicons.glyphMap> = {
  info: 'information-circle',
  success: 'checkmark-circle',
  error: 'alert-circle',
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const translate = useRef(new Animated.Value(14)).current;
  const timer = useRef<any>(null);

  const show = useCallback((message: string, kind: ToastKind = 'info') => {
    if (!message) return;
    if (timer.current) clearTimeout(timer.current);
    setToast({ id: Date.now(), message, kind });
    opacity.setValue(0);
    translate.setValue(14);
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: true, easing: Easing.out(Easing.quad) }),
      Animated.timing(translate, { toValue: 0, duration: 220, useNativeDriver: true, easing: Easing.out(Easing.cubic) }),
    ]).start();
    timer.current = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setToast(null);
      });
    }, 2800);
  }, [opacity, translate]);

  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View pointerEvents="box-none" style={[styles.host, { opacity }]}>
          <Animated.View
            style={[
              styles.toast,
              toast.kind === 'error' && styles.toastError,
              toast.kind === 'success' && styles.toastSuccess,
              { transform: [{ translateY: translate }] },
            ]}
          >
            <Ionicons
              name={ICON[toast.kind]}
              size={16}
              color={toast.kind === 'error' ? theme.colors.error : toast.kind === 'success' ? theme.colors.primary : theme.colors.textMuted}
            />
            <Text style={styles.text} numberOfLines={3}>{toast.message}</Text>
            <Pressable onPress={() => setToast(null)} hitSlop={10} accessibilityLabel="Bildirimi kapat">
              <Ionicons name="close" size={14} color={theme.colors.textDim} />
            </Pressable>
          </Animated.View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 96,
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    maxWidth: 460,
    paddingVertical: 11,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: '#1C2321',
    borderWidth: 1,
    borderColor: theme.colors.borderLight,
    ...theme.shadow.soft,
  },
  toastError: { borderColor: 'rgba(242,109,109,0.5)' },
  toastSuccess: { borderColor: 'rgba(53,224,191,0.45)' },
  text: { ...theme.type.bodySm, color: theme.colors.text, flexShrink: 1 },
});
