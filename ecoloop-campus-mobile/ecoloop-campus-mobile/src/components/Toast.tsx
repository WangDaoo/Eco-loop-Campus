import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, EDGE, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';
import { BOTTOM_TAB_BAR_HEIGHT } from './layoutMetrics';

type Toast = { id: number; message: string; tone: 'success' | 'info' };
type ToastContextValue = { showToast: (message: string, tone?: Toast['tone']) => void };

const ToastContext = createContext<ToastContextValue>({ showToast: () => undefined });
const VISIBLE_MS = 3200;

/**
 * Báo một việc vừa xong mà không chặn tay người dùng. Lỗi và câu hỏi xác nhận vẫn dùng Alert.
 * Toast nằm dưới Sheet/Modal, nên hãy đóng Sheet trước khi gọi.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<Toast | null>(null);
  const opacity = useRef(new Animated.Value(0)).current;
  const nextId = useRef(0);

  const showToast = useCallback((message: string, tone: Toast['tone'] = 'success') => {
    nextId.current += 1;
    setToast({ id: nextId.current, message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start(({ finished }) => {
        if (finished) setToast(current => (current?.id === toast.id ? null : current));
      });
    }, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [opacity, toast]);

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toast ? (
        <Animated.View pointerEvents="none" style={[styles.host, { bottom: insets.bottom + BOTTOM_TAB_BAR_HEIGHT + 12, opacity }]}>
          <View style={styles.toast} accessibilityLiveRegion="polite">
            <Ionicons name={toast.tone === 'success' ? 'checkmark-circle' : 'information-circle'} size={20} color={colors.sky} />
            <Text style={styles.text}>{toast.message}</Text>
          </View>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

const styles = StyleSheet.create({
  host: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: {
    maxWidth: 480,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.brand,
    borderRadius: radius.md,
    borderBottomWidth: EDGE,
    borderBottomColor: colors.brandEdge,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  text: { ...typeScale.label, color: colors.onBrand, flexShrink: 1 },
});
