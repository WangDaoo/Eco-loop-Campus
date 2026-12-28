import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, raised, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';
import type { IconName } from './AppButton';

/** Khung danh sách. card: các ListRow con cách nhau bằng một đường kẻ. pills: mỗi hàng là một nút bạc hà riêng. */
export function ListGroup({ children, variant = 'card' }: { children: React.ReactNode; variant?: 'card' | 'pills' }) {
  const rows = React.Children.toArray(children);
  if (variant === 'pills') {
    return (
      <View style={styles.pills}>
        {rows.map((row, index) => <View key={index} style={styles.pill}>{row}</View>)}
      </View>
    );
  }
  return (
    <View style={styles.group}>
      {rows.map((row, index) => (
        <View key={index} style={index > 0 && styles.divided}>{row}</View>
      ))}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  meta,
  icon,
  leading,
  trailing,
  onPress,
  chevron,
  danger = false,
  selected,
  disabled = false,
  accessibilityLabel,
}: {
  title: string;
  subtitle?: string;
  /** Dòng phụ thứ hai, thường là thời gian. */
  meta?: string;
  icon?: IconName;
  /** Thay cho icon khi cần ảnh, avatar hay dấu nhóm thùng. */
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
  onPress?: () => void;
  /** Mặc định hiện khi hàng bấm được và không có trailing. */
  chevron?: boolean;
  danger?: boolean;
  /** Truyền true/false khi hàng là một lựa chọn: hiện dấu tích thay cho mũi tên đi tiếp. */
  selected?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
}) {
  const isOption = selected !== undefined;
  const showChevron = chevron ?? (Boolean(onPress) && !trailing && !isOption);
  const content = (
    <>
      {leading ?? (icon ? (
        <View style={[styles.icon, danger && styles.iconDanger]}>
          <Ionicons name={icon} size={19} color={danger ? colors.danger : colors.brand} />
        </View>
      ) : null)}
      <View style={styles.body}>
        <Text style={[typeScale.label, styles.title, danger && styles.dangerText]} numberOfLines={2}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle} numberOfLines={2}>{subtitle}</Text> : null}
        {meta ? <Text style={styles.meta} numberOfLines={1}>{meta}</Text> : null}
      </View>
      {trailing ? <View style={styles.trailing}>{trailing}</View> : null}
      {selected ? <Ionicons name="checkmark-circle" size={22} color={colors.leafStrong} /> : null}
      {showChevron ? <Ionicons name="chevron-forward" size={17} color={colors.ink3} /> : null}
    </>
  );

  if (!onPress) return <View style={[styles.row, selected && styles.selected]}>{content}</View>;
  return (
    <Pressable
      accessibilityRole={isOption ? 'radio' : 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={isOption ? { checked: selected, disabled } : { disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.row, selected && styles.selected, pressed && styles.pressed, disabled && styles.disabled]}
    >
      {content}
    </Pressable>
  );
}

/** Một cặp nhãn - giá trị, dùng trong thẻ chi tiết. */
export function KeyValue({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <View style={styles.kv}>
      <Text style={styles.kvLabel}>{label}</Text>
      {typeof value === 'string' || typeof value === 'number' ? <Text style={styles.kvValue}>{value}</Text> : value}
    </View>
  );
}

const styles = StyleSheet.create({
  group: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    overflow: 'hidden',
  },
  pills: { gap: 10 },
  pill: {
    backgroundColor: colors.fresh,
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
  divided: { borderTopWidth: 1, borderTopColor: colors.line },
  row: {
    minHeight: TOUCH_TARGET + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  selected: { backgroundColor: colors.skySoft },
  pressed: { backgroundColor: colors.skySoft },
  disabled: { opacity: 0.5 },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.surfaceSunken,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconDanger: { backgroundColor: colors.dangerSoft },
  body: { flex: 1, minWidth: 0 },
  title: { fontWeight: '600' },
  dangerText: { color: colors.danger },
  subtitle: { ...typeScale.caption, color: colors.ink2 },
  meta: { ...typeScale.tiny, fontWeight: '400', color: colors.ink3, marginTop: 1 },
  trailing: { alignItems: 'flex-end', maxWidth: '48%' },
  kv: { flexDirection: 'row', justifyContent: 'space-between', gap: 16 },
  kvLabel: { ...typeScale.caption, color: colors.ink3 },
  kvValue: { ...typeScale.caption, fontWeight: '600', color: colors.ink, flexShrink: 1, textAlign: 'right' },
});
