import { Ionicons } from '@expo/vector-icons';
import React, { ComponentProps } from 'react';

export type IconName = keyof typeof Ionicons.glyphMap;

/**
 * Biểu tượng chỉ để trang trí. Mỗi hình là một ký tự riêng của phông chữ, nên phải ẩn khỏi trình đọc màn hình:
 * iOS ghép chữ bên trong thành tên nút, VoiceOver sẽ đọc kèm ký tự lạ. Tên nút lấy từ chữ hoặc accessibilityLabel của nút.
 */
export function Icon(props: ComponentProps<typeof Ionicons>) {
  return <Ionicons accessible={false} accessibilityLabel="" importantForAccessibility="no" {...props} />;
}
