import React, { useEffect, useRef } from 'react';
import { Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { IconButton } from './AppButton';
import { Text } from './AppText';

/** Tấm trượt từ dưới lên cho chi tiết, chọn mục và biểu mẫu ngắn. */
export function Sheet({
  visible,
  onClose,
  onClosed,
  title,
  subtitle,
  children,
  footer,
}: {
  visible: boolean;
  onClose: () => void;
  /** Chạy khi tấm đã đóng hẳn. Cửa sổ tiếp theo phải mở ở đây: iPhone bỏ qua cửa sổ được mở trong lúc cửa sổ cũ còn đang đóng. */
  onClosed?: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  /** Nút hành động luôn nằm trong tầm ngón tay, không cuộn theo nội dung. */
  footer?: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const slide = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (!visible) return;
    slide.setValue(1);
    Animated.timing(slide, { toValue: 0, duration: 240, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [slide, visible]);

  // Chỉ iPhone báo lúc đóng xong (onDismiss). Android không báo, nhưng mở cửa sổ mới ngay cũng được.
  const wasVisible = useRef(visible);
  useEffect(() => {
    if (Platform.OS !== 'ios' && wasVisible.current && !visible) onClosed?.();
    wasVisible.current = visible;
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} onDismiss={onClosed} statusBarTranslucent>
      <KeyboardAvoidingView style={[styles.root, { paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Đóng" />
        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.panel,
            { maxHeight: height * 0.9 - insets.top },
            { transform: [{ translateY: slide.interpolate({ inputRange: [0, 1], outputRange: [0, 320] }) }] },
          ]}
        >
          <View style={styles.header}>
            <View style={styles.headerText}>
              <Text accessibilityRole="header" style={typeScale.heading}>{title}</Text>
              {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
            </View>
            <IconButton icon="close" label="Đóng" onPress={onClose} />
          </View>
          <ScrollView
            style={styles.scroll}
            contentContainerStyle={[styles.content, !footer && { paddingBottom: insets.bottom + 20 }]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? <View style={[styles.footer, { paddingBottom: insets.bottom + 14 }]}>{footer}</View> : null}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(28, 52, 60, 0.6)' },
  panel: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    overflow: 'hidden',
    // flexShrink cho phép panel co lại khi bàn phím mở, giữ tiêu đề và nút đóng luôn hiển thị.
    flexShrink: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingLeft: 20,
    paddingRight: 12,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  headerText: { flex: 1, minWidth: 0 },
  subtitle: { ...typeScale.caption, color: colors.ink3 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { padding: 16, gap: 14 },
  footer: { flexDirection: 'column', gap: 10, paddingHorizontal: 16, paddingTop: 14, borderTopWidth: 1, borderTopColor: colors.line },
});
