import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BinGroupId, getBinGroupLabel, resolveBinGroupId } from '../services/binGroupPresentation';
import { binGroupColors, colors, radius } from '../theme/colors';
import { Text } from './AppText';
import type { IconName } from './AppButton';

const icons: Record<BinGroupId, IconName> = {
  organic: 'leaf',
  recycle: 'sync',
  hazard: 'battery-half',
  remain: 'trash',
};

/** Ô màu của nhóm thùng, dùng làm leading của ListRow. */
export function BinGroupMark({ group, size = 36 }: { group: string | undefined; size?: number }) {
  const id = resolveBinGroupId(group) ?? 'remain';
  return (
    <View style={[styles.mark, { width: size, height: size, backgroundColor: binGroupColors[id] }]}>
      <Ionicons name={icons[id]} size={Math.round(size * 0.5)} color="#ffffff" />
    </View>
  );
}

/** Chấm màu kèm tên nhóm. Màu không bao giờ đứng một mình. */
export function BinGroupLabel({ group }: { group: string | undefined }) {
  const id = resolveBinGroupId(group);
  return (
    <View style={styles.label}>
      <View style={[styles.dot, { backgroundColor: id ? binGroupColors[id] : colors.lineStrong }]} />
      <Text style={styles.text} numberOfLines={1}>{getBinGroupLabel(group)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 3 },
  text: { fontSize: 13, lineHeight: 19, color: colors.ink2, flexShrink: 1 },
});
