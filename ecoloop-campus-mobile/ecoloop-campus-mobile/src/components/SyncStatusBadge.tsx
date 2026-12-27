import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';
import { getSyncStatusCopy } from './syncStatusCopy';

type SyncSource = 'backend';
export { getSyncStatusCopy } from './syncStatusCopy';

/** Im lặng khi mọi thứ bình thường. Khi mất kết nối thì hiện một dải mỏng dưới tiêu đề, kèm nút thử lại. */
export function SyncStatusBadge({
  syncSource,
  syncError,
  onRetry,
}: {
  syncSource: SyncSource;
  syncError: string;
  onRetry?: () => Promise<void>;
}) {
  const copy = getSyncStatusCopy(syncSource, syncError);
  if (copy.tone !== 'warning') return null;

  return (
    <View style={styles.bar} accessibilityRole="alert" accessibilityLabel={`${copy.title}. ${copy.detail}`}>
      <Ionicons name="cloud-offline-outline" size={18} color={colors.warn} />
      <Text style={styles.detail} numberOfLines={2}>{copy.detail}</Text>
      {onRetry ? (
        <Pressable accessibilityRole="button" onPress={() => void onRetry()} hitSlop={12} style={({ pressed }) => pressed && styles.pressed}>
          <Text style={styles.retry}>Thử lại</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 9,
    backgroundColor: colors.warnSoft,
    borderBottomWidth: 1,
    borderBottomColor: colors.warnLine,
  },
  detail: { ...typeScale.caption, flex: 1, minWidth: 0, color: colors.ink },
  retry: { ...typeScale.label, fontWeight: '600', color: colors.warn },
  pressed: { opacity: 0.6 },
});
