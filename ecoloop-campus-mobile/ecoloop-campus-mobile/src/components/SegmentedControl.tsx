import React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, raised } from '../theme/colors';
import { Text } from './AppText';

type Option<T extends string> = { id: T; label: string; count?: number };

/** Chuyển giữa 2 đến 4 phần của cùng một màn hình. */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: ReadonlyArray<Option<T>>;
  value: T;
  onChange: (id: T) => void;
  label: string;
}) {
  return (
    <View style={styles.track} accessibilityRole="tablist" accessibilityLabel={label}>
      {options.map(option => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => onChange(option.id)}
            style={[styles.segment, active && styles.segmentActive]}
          >
            <Text
              style={[styles.text, active && styles.textActive]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              maxFontSizeMultiplier={1.15}
            >
              {option.label}
              {option.count ? ` (${option.count})` : ''}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Lựa chọn ngắn hoặc bộ lọc. wrap: xuống dòng; mặc định cuộn ngang. */
export function ChipGroup<T extends string>({
  options,
  value,
  onChange,
  label,
  wrap = false,
}: {
  options: ReadonlyArray<Option<T>>;
  value: T;
  onChange: (id: T) => void;
  label: string;
  wrap?: boolean;
}) {
  const chips = options.map(option => {
    const active = option.id === value;
    return (
      <Pressable
        key={option.id}
        accessibilityRole="radio"
        accessibilityState={{ selected: active, checked: active }}
        onPress={() => onChange(option.id)}
        hitSlop={4}
        style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && !active && styles.chipPressed]}
      >
        <Text style={[styles.chipText, active && styles.chipTextActive]}>
          {option.label}
          {option.count ? ` (${option.count})` : ''}
        </Text>
      </Pressable>
    );
  });

  if (wrap) return <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.wrap}>{chips}</View>;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel={label} style={styles.scroller} contentContainerStyle={styles.scrollContent}>
      {chips}
    </ScrollView>
  );
}

export function ProgressBar({ value, label, tone = 'ok' }: { value: number; label: string; tone?: 'ok' | 'warn' | 'danger' }) {
  const percent = Math.max(0, Math.min(100, Math.round(Number.isFinite(value) ? value : 0)));
  const color = tone === 'danger' ? colors.danger : tone === 'warn' ? colors.warn : colors.leafStrong;
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      style={styles.progressTrack}
    >
      <View style={[styles.progressFill, { width: `${percent}%`, backgroundColor: color }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 24, backgroundColor: colors.surface, ...raised },
  segment: { flex: 1, minHeight: 40, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, paddingHorizontal: 4 },
  segmentActive: { backgroundColor: colors.leafStrong },
  text: { fontSize: 13, lineHeight: 19, fontWeight: '500', color: colors.ink2 },
  textActive: { fontWeight: '700', color: '#ffffff' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scroller: { marginHorizontal: -16, flexGrow: 0 },
  scrollContent: { paddingHorizontal: 16, gap: 8 },
  chip: {
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.skySoftEdge,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
  },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipPressed: { backgroundColor: colors.skySoft },
  chipText: { fontSize: 13, lineHeight: 19, fontWeight: '600', color: colors.ink2 },
  chipTextActive: { color: '#ffffff', fontWeight: '600' },
  progressTrack: { height: 8, borderRadius: 4, backgroundColor: '#c3dfe9', overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4 },
});
