import React from 'react';
import { Path, Rect, Svg } from 'react-native-svg';
import { colors } from '../theme/colors';

/** Cùng hình với public/icon.svg của trang quản trị, theo bảng màu của app. */
export function BrandMark({ size = 40 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityLabel="Eco-loop Campus">
      <Rect width="64" height="64" rx="15" fill={colors.brand} />
      <Path d="M48.5 32a16.5 16.5 0 1 1-6.2-12.9" fill="none" stroke={colors.sky} strokeWidth="6" strokeLinecap="round" />
      <Path d="M43.6 9.6v10.6H33" fill="none" stroke={colors.sky} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M26 26.5h12l-1.5 13a2.5 2.5 0 0 1-2.5 2.2h-4a2.5 2.5 0 0 1-2.5-2.2z" fill={colors.panel} />
    </Svg>
  );
}
