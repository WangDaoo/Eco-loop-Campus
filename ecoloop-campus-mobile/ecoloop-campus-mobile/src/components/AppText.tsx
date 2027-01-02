import React, { forwardRef } from 'react';
import { Platform, StyleSheet, Text as NativeText, TextInput as NativeTextInput } from 'react-native';
import type { StyleProp, TextInputProps, TextProps, TextStyle } from 'react-native';
import { colors } from '../theme/colors';
import { resolveFontFamily } from '../theme/typography';
import { IosTextInput } from './IosTextInput';

/** Người dùng tăng cỡ chữ hệ thống vẫn đọc được mà không vỡ bố cục. */
const MAX_FONT_SCALE = 1.3;

function withBrandFont(style: StyleProp<TextStyle>): TextStyle {
  const { fontWeight, fontFamily, ...rest } = StyleSheet.flatten(style) ?? {};
  return { ...rest, fontFamily: fontFamily ?? resolveFontFamily(fontWeight) };
}

/** Dùng thay cho Text của React Native ở mọi màn hình. */
export const Text = forwardRef<NativeText, TextProps>(function Text({ style, ...props }, ref) {
  return <NativeText ref={ref} maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} style={[styles.base, withBrandFont(style)]} />;
});

/** Chữ lồng trong một Text khác: chỉ đổi phần được truyền vào, không đặt lại màu và cỡ. */
export function Strong({ style, ...props }: TextProps) {
  return <NativeText maxFontSizeMultiplier={MAX_FONT_SCALE} {...props} style={withBrandFont([{ fontWeight: '600' }, style])} />;
}

const NUMBER_PADS: TextInputProps['keyboardType'][] = ['number-pad', 'decimal-pad', 'phone-pad', 'numeric'];

const PlatformTextInput = Platform.OS === 'ios' ? IosTextInput : NativeTextInput;

/** Ô nhập trần. Trong biểu mẫu hãy dùng TextField để có nhãn và lỗi. */
export const TextInput = forwardRef<NativeTextInput, TextInputProps>(function TextInput({ style, ...props }, ref) {
  // Bàn phím số của iPhone không có phím xuống dòng. Chỉ với 'done' hệ thống mới thêm thanh có nút Xong để cất bàn phím.
  const needsDoneBar = Platform.OS === 'ios' && NUMBER_PADS.includes(props.keyboardType);
  return (
    <PlatformTextInput
      ref={ref}
      maxFontSizeMultiplier={MAX_FONT_SCALE}
      placeholderTextColor={colors.ink3}
      selectionColor={colors.brand}
      {...props}
      returnKeyType={needsDoneBar ? 'done' : props.returnKeyType}
      style={[styles.input, withBrandFont(style)]}
    />
  );
});

const styles = StyleSheet.create({
  base: { color: colors.ink, fontSize: 15 },
  input: { color: colors.ink, fontSize: 15 },
});
