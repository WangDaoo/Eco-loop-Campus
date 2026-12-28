import React from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, raised } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';

export function Card({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Tiêu đề một nhóm nội dung, kèm tối đa một liên kết ở mép phải. */
export function SectionHeader({
  title,
  hint,
  actionLabel,
  onAction,
}: {
  title: string;
  hint?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View>
      <View style={styles.section}>
        <Text accessibilityRole="header" style={[typeScale.heading, styles.title]}>{title}</Text>
        {actionLabel && onAction ? (
          <Pressable accessibilityRole="button" onPress={onAction} hitSlop={14} style={({ pressed }) => pressed && styles.pressed}>
            <Text style={styles.action}>{actionLabel}</Text>
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text style={styles.hint}>{hint}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    padding: 16,
    gap: 12,
  },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flex: 1, minWidth: 0, color: colors.brand },
  hint: { ...typeScale.caption, color: colors.ink3, marginTop: 1 },
  action: { ...typeScale.label, fontWeight: '600', color: colors.actionText },
  pressed: { opacity: 0.6 },
});
