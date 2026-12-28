import type { TextStyle } from 'react-native';

export const fontFamilies = {
  regular: 'BeVietnamPro_400Regular',
  medium: 'BeVietnamPro_500Medium',
  semibold: 'BeVietnamPro_600SemiBold',
  bold: 'BeVietnamPro_700Bold',
  /** Chỉ dùng cho khẩu hiệu ở màn đăng nhập. */
  extrabold: 'BeVietnamPro_800ExtraBold',
} as const;

/**
 * Mỗi độ đậm của Be Vietnam Pro là một file font riêng. Android không tự ghép
 * fontWeight với họ font tuỳ chỉnh, nên phải đổi fontWeight sang đúng tên họ.
 */
export function resolveFontFamily(fontWeight?: TextStyle['fontWeight']) {
  const weight = fontWeight === 'bold' ? 700 : fontWeight === undefined || fontWeight === 'normal' ? 400 : Number(fontWeight);
  if (weight >= 700) return fontFamilies.bold;
  if (weight >= 600) return fontFamilies.semibold;
  if (weight >= 500) return fontFamilies.medium;
  return fontFamilies.regular;
}

/** Cỡ chữ của app. lineHeight chừa chỗ cho dấu tiếng Việt xếp chồng (ế, ộ, ữ). */
export const typeScale = {
  display: { fontSize: 32, lineHeight: 42, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700' },
  heading: { fontSize: 17, lineHeight: 24, fontWeight: '600' },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  caption: { fontSize: 13, lineHeight: 19, fontWeight: '400' },
  tiny: { fontSize: 12, lineHeight: 17, fontWeight: '500' },
} satisfies Record<string, TextStyle>;
