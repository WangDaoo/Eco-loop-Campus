import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, EDGE, radius, TOUCH_TARGET } from '../theme/colors';
import { Text } from './AppText';

export type IconName = keyof typeof Ionicons.glyphMap;
export type ButtonVariant = 'primary' | 'light' | 'danger' | 'ghost';

type AppButtonProps = {
  title: string;
  onPress: () => void;
  /** primary: việc chính của màn hình (mỗi màn hình một nút). light: việc phụ. danger: từ chối, hủy, xóa. ghost: nút chữ. */
  variant?: ButtonVariant;
  size?: 'md' | 'sm';
  icon?: IconName;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

export function AppButton({
  title,
  onPress,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  disabled = false,
  style,
  accessibilityLabel,
  accessibilityHint,
}: AppButtonProps) {
  const inactive = disabled || loading;
  const look = inactive && !loading ? disabledLook(variant) : looks[variant];

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      hitSlop={size === 'sm' ? 6 : undefined}
      style={({ pressed }) => [
        styles.button,
        variant === 'ghost' && styles.flat,
        size === 'sm' && styles.small,
        { backgroundColor: look.background, borderColor: look.border, borderBottomColor: look.edge },
        // Lún xuống bằng transform để nội dung bên dưới không bị giật theo.
        pressed && { backgroundColor: look.pressed, borderBottomColor: look.pressed },
        pressed && variant !== 'ghost' && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={look.text} />
      ) : icon ? (
        <Ionicons name={icon} size={size === 'sm' ? 17 : 19} color={look.text} />
      ) : null}
      <Text
        style={[styles.text, size === 'sm' && styles.smallText, { color: look.text }]}
        // Không thu nhỏ chữ để ép một dòng: trên Android cách đó làm mất từ cuối ("Chụp ảnh rác" → "Chụp ảnh").
        numberOfLines={2}
        maxFontSizeMultiplier={1.2}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/** Nút chỉ có biểu tượng: bắt buộc có nhãn cho trình đọc màn hình. */
export function IconButton({
  icon,
  label,
  onPress,
  badge = false,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  /** Chấm báo có mục mới. */
  badge?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.iconPressed,
        disabled && styles.iconDisabled,
      ]}
    >
      <Ionicons name={icon} size={21} color={colors.ink2} />
      {badge ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

type Look = { background: string; pressed: string; border: string; edge: string; text: string };

const looks: Record<ButtonVariant, Look> = {
  primary: { background: colors.accent, pressed: colors.accentPressed, border: colors.accent, edge: colors.accent, text: colors.onAccent },
  light: { background: colors.surface, pressed: colors.skySoft, border: colors.line, edge: colors.skySoftEdge, text: colors.ink2 },
  danger: { background: colors.surface, pressed: colors.dangerSoft, border: colors.dangerLine, edge: colors.dangerLine, text: colors.danger },
  ghost: { background: 'transparent', pressed: colors.actionSoft, border: 'transparent', edge: 'transparent', text: colors.actionText },
};

function disabledLook(variant: ButtonVariant): Look {
  if (variant === 'ghost') return { ...looks.ghost, text: colors.ink3 };
  return { background: '#ece6e2', pressed: '#ece6e2', border: '#ece6e2', edge: '#d8cec8', text: colors.ink3 };
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET + EDGE,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 2,
    borderBottomWidth: EDGE,
    borderRadius: radius.xl,
    paddingHorizontal: 18,
    paddingVertical: 9,
  },
  small: { minHeight: 42, paddingHorizontal: 13, paddingVertical: 6, gap: 6 },
  flat: { minHeight: TOUCH_TARGET, borderBottomWidth: 2 },
  pressed: { transform: [{ translateY: 2 }] },
  text: { fontSize: 16, lineHeight: 23, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  smallText: { fontSize: 13, lineHeight: 19 },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconPressed: { backgroundColor: colors.skySoft },
  iconDisabled: { opacity: 0.4 },
  dot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.surface,
    backgroundColor: colors.danger,
  },
});
