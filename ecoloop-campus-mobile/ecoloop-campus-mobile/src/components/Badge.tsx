import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius } from '../theme/colors';
import { Text } from './AppText';
import type { IconName } from './AppButton';

/** Khớp với SubmissionStatusTone và PredictionStatusTone để truyền thẳng kết quả hàm trình bày. */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'muted';

export const toneLooks: Record<Tone, { background: string; border: string; text: string; icon: IconName }> = {
  success: { background: colors.okSoft, border: colors.okLine, text: colors.ok, icon: 'checkmark-circle' },
  warning: { background: colors.warnSoft, border: colors.warnLine, text: colors.warn, icon: 'time' },
  danger: { background: colors.dangerSoft, border: colors.dangerLine, text: colors.danger, icon: 'close-circle' },
  info: { background: colors.infoSoft, border: colors.infoLine, text: colors.info, icon: 'information-circle' },
  muted: { background: colors.surfaceSunken, border: colors.line, text: colors.ink2, icon: 'ellipse-outline' },
};

export function Badge({ label, tone = 'muted', icon }: { label: string; tone?: Tone; icon?: IconName | false }) {
  const look = toneLooks[tone];
  const iconName = icon === false ? undefined : icon ?? look.icon;
  return (
    <View style={[styles.badge, { backgroundColor: look.background, borderColor: look.border }]}>
      {iconName ? <Ionicons name={iconName} size={13} color={look.text} /> : null}
      {/* Hai dòng: nhãn trạng thái bị cắt giữa chừng thì mất nghĩa khi phóng to chữ. */}
      <Text style={[styles.text, { color: look.text }]} numberOfLines={2}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  text: { fontSize: 12, lineHeight: 17, fontWeight: '600', flexShrink: 1 },
});
