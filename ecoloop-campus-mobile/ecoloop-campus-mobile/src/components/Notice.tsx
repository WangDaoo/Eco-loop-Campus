import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, raised } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { AppButton, IconName } from './AppButton';
import { Text } from './AppText';
import { Tone, toneLooks } from './Badge';
import { Mascot } from './Mascot';

/** Thông báo nằm trong trang: nói chuyện gì xảy ra và làm gì tiếp theo. */
export function Notice({
  tone = 'info',
  title,
  message,
  icon,
  actionLabel,
  onAction,
}: {
  tone?: Tone;
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const look = toneLooks[tone];
  return (
    <View
      accessibilityRole={tone === 'danger' || tone === 'warning' ? 'alert' : undefined}
      style={[styles.notice, { backgroundColor: look.background, borderColor: look.border }]}
    >
      <Ionicons name={icon ?? (tone === 'warning' ? 'alert-circle' : look.icon)} size={20} color={look.text} style={styles.noticeIcon} />
      <View style={styles.noticeBody}>
        <Text style={[typeScale.label, styles.noticeTitle, { color: look.text }]}>{title}</Text>
        {message ? <Text style={[typeScale.caption, { color: colors.ink2 }]}>{message}</Text> : null}
        {actionLabel && onAction ? (
          <AppButton title={actionLabel} onPress={onAction} variant="light" size="sm" style={styles.noticeAction} />
        ) : null}
      </View>
    </View>
  );
}

const mascots = {
  /** Vẫy tay chào. */
  wave: { arms: 'wave', eyes: 'open', mouth: 'smile' },
  /** Giơ hai tay reo vui. */
  recycle: { arms: 'cheer', eyes: 'happy', mouth: 'open' },
} as const;
export type MascotName = keyof typeof mascots;

/** Linh vật của app. Chỉ để trang trí nên trình đọc màn hình bỏ qua. */
export function MascotImage({ name, size = 132 }: { name: MascotName; size?: number }) {
  return <Mascot size={size} {...mascots[name]} />;
}

/** Danh sách trống: nói vì sao trống và mở đường làm việc tiếp theo. */
export function EmptyState({
  icon,
  mascot,
  title,
  message,
  actionLabel,
  onAction,
}: {
  icon: IconName;
  /** Hiện linh vật thay cho biểu tượng. */
  mascot?: MascotName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      {mascot ? (
        <MascotImage name={mascot} />
      ) : (
        <View style={styles.emptyIcon}>
          <Ionicons name={icon} size={24} color={colors.brand} />
        </View>
      )}
      <Text style={[typeScale.bodyStrong, styles.center]}>{title}</Text>
      {message ? <Text style={[typeScale.caption, styles.center, styles.emptyMessage]}>{message}</Text> : null}
      {actionLabel && onAction ? <AppButton title={actionLabel} onPress={onAction} variant="light" size="sm" style={styles.emptyAction} /> : null}
    </View>
  );
}

export function LoadingState({ label = 'Đang tải dữ liệu…' }: { label?: string }) {
  return (
    <View style={styles.loading} accessibilityRole="progressbar" accessibilityLabel={label}>
      <ActivityIndicator size="small" color={colors.brand} />
      <Text style={[typeScale.caption, { color: colors.ink3 }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: radius.md, padding: 12 },
  noticeIcon: { marginTop: 1 },
  noticeBody: { flex: 1, minWidth: 0, gap: 2 },
  noticeTitle: { fontWeight: '600' },
  noticeAction: { alignSelf: 'flex-start', marginTop: 8 },
  empty: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    paddingVertical: 22,
    paddingHorizontal: 16,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.skySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  center: { textAlign: 'center' },
  emptyMessage: { color: colors.ink3, marginTop: 4, maxWidth: 300 },
  emptyAction: { marginTop: 14 },
  loading: { alignItems: 'center', gap: 10, paddingVertical: 28 },
});
