import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, TOUCH_TARGET } from '../theme/colors';
import { Text } from './AppText';

export type IconName = keyof typeof Ionicons.glyphMap;
export type ButtonVariant = 'primary' | 'light' | 'danger' | 'ghost' | 'lime' | 'onForest';

type AppButtonProps = {
  title: string;
  onPress: () => void;
  /** primary: việc chính của màn hình (mỗi màn hình một nút). light: việc phụ. danger: từ chối, hủy, xóa. ghost: nút chữ. lime: việc chính trên nền xanh đậm. onForest: việc phụ trên nền xanh đậm. */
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
        size === 'sm' && styles.small,
        { backgroundColor: pressed ? look.pressed : look.background, borderColor: look.border },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={look.text} />
      ) : icon ? (
        <Ionicons name={icon} size={size === 'sm' ? 17 : 19} color={look.text} />
      ) : null}
      <Text style={[styles.text, size === 'sm' && styles.smallText, { color: look.text }]} numberOfLines={1}>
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
  onForest = false,
  badge = false,
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  onForest?: boolean;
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
        onForest && styles.iconButtonOnForest,
        pressed && (onForest ? styles.iconPressedOnForest : styles.iconPressed),
        disabled && styles.iconDisabled,
      ]}
    >
      <Ionicons name={icon} size={21} color={onForest ? colors.onForest : colors.ink} />
      {badge ? <View style={[styles.dot, onForest && styles.dotOnForest]} /> : null}
    </Pressable>
  );
}

type Look = { background: string; pressed: string; border: string; text: string };

const looks: Record<ButtonVariant, Look> = {
  primary: { background: colors.forest600, pressed: colors.forest700, border: colors.forest600, text: '#ffffff' },
  light: { background: colors.surface, pressed: colors.surfaceSunken, border: colors.lineStrong, text: colors.ink },
  danger: { background: colors.surface, pressed: colors.dangerSoft, border: colors.dangerLine, text: colors.danger },
  ghost: { background: 'transparent', pressed: colors.forest100, border: 'transparent', text: colors.forest600 },
  lime: { background: colors.lime, pressed: '#b2dd3f', border: colors.lime, text: colors.forest900 },
  onForest: { background: 'transparent', pressed: colors.forest700, border: colors.lineOnForest, text: colors.onForest },
};

function disabledLook(variant: ButtonVariant): Look {
  if (variant === 'ghost') return { ...looks.ghost, text: colors.ink3 };
  if (variant === 'onForest') return { ...looks.onForest, text: colors.onForest2 };
  if (variant === 'lime') return { background: colors.forest700, pressed: colors.forest700, border: colors.forest700, text: colors.onForest2 };
  return { background: '#e6ebe6', pressed: '#e6ebe6', border: '#e6ebe6', text: colors.ink3 };
}

const styles = StyleSheet.create({
  button: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.sm,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  small: { minHeight: 38, paddingHorizontal: 12, paddingVertical: 6, gap: 6 },
  text: { fontSize: 15, lineHeight: 22, fontWeight: '600', flexShrink: 1 },
  smallText: { fontSize: 13, lineHeight: 19 },
  iconButton: {
    width: 42,
    height: 42,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconButtonOnForest: { borderWidth: 1, borderColor: colors.lineOnForest },
  iconPressed: { backgroundColor: colors.forest100 },
  iconPressedOnForest: { backgroundColor: colors.forest700 },
  iconDisabled: { opacity: 0.4 },
  dot: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 9,
    height: 9,
    borderRadius: 5,
    borderWidth: 1.5,
    borderColor: colors.canvas,
    backgroundColor: colors.danger,
  },
  dotOnForest: { backgroundColor: colors.lime, borderColor: colors.forest900 },
});
