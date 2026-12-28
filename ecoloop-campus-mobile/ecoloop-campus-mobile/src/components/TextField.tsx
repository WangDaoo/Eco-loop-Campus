import React, { forwardRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput as NativeTextInput, View } from 'react-native';
import type { TextInputProps } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text, TextInput } from './AppText';
import type { IconName } from './AppButton';

type TextFieldProps = Omit<TextInputProps, 'style'> & {
  label: string;
  /** Hướng dẫn ngắn dưới ô nhập; bị thay bằng error khi có lỗi. */
  helper?: string;
  error?: string;
  icon?: IconName;
  /** Đơn vị ở mép phải, ví dụ "kg". */
  suffix?: string;
  /** Ô mật khẩu có nút hiện/ẩn. */
  password?: boolean;
  /** Gọi khi người dùng bật/tắt hiện mật khẩu (chỉ dùng cho ô password). */
  onRevealChange?: (revealed: boolean) => void;
};

export const TextField = forwardRef<NativeTextInput, TextFieldProps>(function TextField(
  { label, helper, error, icon, suffix, password = false, onRevealChange, multiline, editable = true, onFocus, onBlur, ...props },
  ref
) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.box,
          multiline && styles.boxMultiline,
          focused && styles.boxFocused,
          Boolean(error) && styles.boxError,
          !editable && styles.boxDisabled,
        ]}
      >
        {icon ? <Ionicons name={icon} size={19} color={colors.ink3} /> : null}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error || helper}
          multiline={multiline}
          editable={editable}
          secureTextEntry={password && !revealed}
          autoCapitalize={password ? 'none' : undefined}
          autoCorrect={password ? false : undefined}
          onFocus={event => {
            setFocused(true);
            onFocus?.(event);
          }}
          onBlur={event => {
            setFocused(false);
            onBlur?.(event);
          }}
          {...props}
          style={[styles.input, multiline && styles.inputMultiline]}
        />
        {suffix ? <Text style={styles.suffix}>{suffix}</Text> : null}
        {password ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
            onPress={() => {
              const next = !revealed;
              setRevealed(next);
              onRevealChange?.(next);
            }}
            hitSlop={10}
          >
            <Ionicons name={revealed ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.ink2} />
          </Pressable>
        ) : null}
      </View>
      <FieldMessage error={error} helper={helper} />
    </View>
  );
});

/** Dòng chữ dưới một ô nhập: lỗi (kèm biểu tượng, đọc được bằng trình đọc màn hình) thay cho hướng dẫn. */
export function FieldMessage({ error, helper }: { error?: string; helper?: string }) {
  if (error) {
    return (
      <View style={styles.message} accessibilityLiveRegion="polite">
        <Ionicons name="alert-circle" size={15} color={colors.danger} style={styles.messageIcon} />
        <Text style={[styles.helper, styles.errorText]}>{error}</Text>
      </View>
    );
  }
  return helper ? <Text style={styles.helper}>{helper}</Text> : null;
}

export const fieldStyles = StyleSheet.create({
  field: { gap: 6 },
  label: { ...typeScale.label, fontWeight: '600', color: colors.ink },
  box: {
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.surface,
    borderWidth: 2,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: 14,
  },
  helper: { ...typeScale.caption, color: colors.ink3, flexShrink: 1 },
});

const styles = StyleSheet.create({
  ...fieldStyles,
  boxMultiline: { alignItems: 'flex-start', paddingVertical: 4 },
  boxFocused: { borderColor: colors.brand },
  boxError: { borderColor: colors.danger },
  boxDisabled: { backgroundColor: colors.surfaceSunken, borderColor: colors.line },
  input: { flex: 1, minWidth: 0, paddingVertical: 10, paddingHorizontal: 0 },
  inputMultiline: { minHeight: 88, textAlignVertical: 'top', lineHeight: 22 },
  suffix: { ...typeScale.label, color: colors.ink3 },
  message: { flexDirection: 'row', gap: 5, alignItems: 'flex-start' },
  // Ngang tầm mắt với dòng chữ đầu tiên, kể cả khi lỗi dài hai dòng.
  messageIcon: { marginTop: 3 },
  errorText: { color: colors.danger },
});
