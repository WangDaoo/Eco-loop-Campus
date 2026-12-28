import React, { useEffect, useMemo, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Screen, DEFAULT_BOTTOM_CLEARANCE } from '../components/Screen';
import { CampusLeafletMap } from '../components/CampusLeafletMap';
import { AppButton } from '../components/AppButton';
import { Badge, Tone } from '../components/Badge';
import { BinGroupMark } from '../components/BinGroupMark';
import { DataEmptyState } from '../components/DataEmptyState';
import { ProgressBar } from '../components/SegmentedControl';
import { Text } from '../components/AppText';
import { useAppContext } from '../context/AppContext';
import {
  getStationCapacityLevel,
  getStationStatusLabel,
  isStationAcceptingWaste,
} from '../services/stationPresentation';
import { BIN_GROUPS, BinGroupId, getBinGroupLabel, resolveBinGroupId } from '../services/binGroupPresentation';
import { colors, radius, raised, space } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { BinStation } from '../types';

type GroupFilter = BinGroupId | 'all';

function hasMapPosition(station: BinStation) {
  return typeof station.mapX === 'number' && typeof station.mapY === 'number';
}

function capacityTone(station: BinStation): 'ok' | 'warn' | 'danger' {
  const lv = getStationCapacityLevel(station);
  if (lv === 'full') return 'danger';
  if (lv === 'warning') return 'warn';
  return 'ok';
}

function statusBadgeTone(station: BinStation): Tone {
  if (station.status === 'full') return 'danger';
  if (station.status === 'maintenance') return 'warning';
  if (station.status === 'closed') return 'muted';
  return 'success';
}

export default function MapScreen() {
  const { stations } = useAppContext();
  const navigation = useNavigation<any>();
  const { height: windowHeight, width: windowWidth } = useWindowDimensions();
  // Khuôn viên nằm ngang (tỉ lệ khoảng 3:2), nên bản đồ cao theo bề rộng để không thừa khoảng trống.
  const mapHeight = Math.round(Math.min(windowHeight * 0.47, windowWidth * 0.82));

  const [selected, setSelected] = useState<BinStation | null>(null);
  const [focusRequestId, setFocusRequestId] = useState(0);
  const [mapGestureActive, setMapGestureActive] = useState(false);
  const [groupFilter, setGroupFilter] = useState<GroupFilter>('all');
  const [acceptingOnly, setAcceptingOnly] = useState(false);

  function selectStation(station: BinStation, focusMap = false) {
    setSelected(station);
    if (focusMap && hasMapPosition(station)) setFocusRequestId(value => value + 1);
  }

  function beginMapGestureCapture() {
    setMapGestureActive(true);
    return false;
  }

  function endMapGesture() {
    setMapGestureActive(false);
  }

  // Trạm đang chọn được cập nhật khi danh sách trạm thay đổi theo thời gian thực
  useEffect(() => {
    if (!selected) return;
    const latest = stations.find(station => station.id === selected.id);
    setSelected(latest ?? null);
  }, [selected, stations]);

  const filteredStations = useMemo(() => {
    let list = stations;
    if (groupFilter !== 'all') {
      list = list.filter(s => resolveBinGroupId(s.binGroup) === groupFilter);
    }
    if (acceptingOnly) {
      list = list.filter(s => isStationAcceptingWaste(s));
    }
    // Trạm đang nhận rác hiển thị trước, sau đó sắp xếp theo tên
    return list.slice().sort((a, b) => {
      const aOk = isStationAcceptingWaste(a) ? 0 : 1;
      const bOk = isStationAcceptingWaste(b) ? 0 : 1;
      if (aOk !== bOk) return aOk - bOk;
      return a.name.localeCompare(b.name, 'vi');
    });
  }, [stations, groupFilter, acceptingOnly]);

  const selectedGroup = selected ? resolveBinGroupId(selected.binGroup) : null;
  const selectedExamples = selectedGroup ? (BIN_GROUPS.find(g => g.id === selectedGroup)?.examples ?? '') : '';

  // M15: bản đồ hiện cùng tập trạm đã lọc; giữ trạm đang chọn dù không khớp bộ lọc.
  const mapStations = useMemo(() => {
    if (!selected || filteredStations.some(s => s.id === selected.id)) return filteredStations;
    return [...filteredStations, selected];
  }, [filteredStations, selected]);

  return (
    <Screen
      scroll
      title="Bản đồ"
      noPadding
      contentContainerStyle={styles.pageContent}
      bottomClearance={DEFAULT_BOTTOM_CLEARANCE + 96}
      scrollEnabled={!mapGestureActive}
    >
      {/* Bộ lọc theo nhóm thùng và trạng thái nhận rác */}
      <View style={styles.filterRow}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
        >
          <Pressable
            accessibilityRole="radio"
            accessibilityState={{ checked: groupFilter === 'all' }}
            onPress={() => setGroupFilter('all')}
            style={[styles.chip, groupFilter === 'all' && styles.chipActive]}
          >
            <Text style={[styles.chipText, groupFilter === 'all' && styles.chipTextActive]}>Tất cả</Text>
          </Pressable>
          <Pressable
            accessibilityRole="switch"
            accessibilityState={{ checked: acceptingOnly }}
            onPress={() => setAcceptingOnly(v => !v)}
            hitSlop={{ top: 4, bottom: 4 }}
            style={[styles.chip, acceptingOnly && styles.chipActive]}
          >
            <Ionicons name={acceptingOnly ? 'checkmark-circle' : 'checkmark-circle-outline'} size={17} color={acceptingOnly ? colors.sky : colors.brand} />
            <Text style={[styles.chipText, acceptingOnly && styles.chipTextActive]}>Đang nhận rác</Text>
          </Pressable>
          <View style={styles.chipDivider} />
          {BIN_GROUPS.map(g => {
            const active = groupFilter === g.id;
            return (
              <Pressable
                key={g.id}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setGroupFilter(g.id)}
                style={[styles.chip, styles.chipWithMark, active && styles.chipActive]}
              >
                <BinGroupMark group={g.id} size={18} />
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{g.label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Bản đồ Leaflet offline, cùng cơ chế pan/zoom/focus như web admin. */}
      <View
        style={[styles.mapCard, { height: mapHeight }]}
        onStartShouldSetResponderCapture={beginMapGestureCapture}
        onMoveShouldSetResponderCapture={beginMapGestureCapture}
        onTouchStart={beginMapGestureCapture}
        onTouchEnd={endMapGesture}
        onTouchCancel={endMapGesture}
      >
        <CampusLeafletMap
          stations={mapStations}
          selectedStationId={selected?.id}
          focusRequestId={focusRequestId}
          onSelect={station => selectStation(station)}
          onGestureActiveChange={setMapGestureActive}
          style={styles.map}
        />
      </View>

      <View style={styles.stationContent}>
        {/* Chi tiết trạm đang chọn */}
        {selected && (
          <View style={styles.detailCard}>
            <View style={styles.detailHeader}>
              <BinGroupMark group={selected.binGroup} size={32} />
              <View style={styles.detailTitleBlock}>
                <Text style={[typeScale.bodyStrong, styles.detailName]} numberOfLines={1}>{selected.name}</Text>
                <Text style={[typeScale.caption, styles.detailPlace]} numberOfLines={1}>{selected.location}</Text>
              </View>
              <Badge label={getStationStatusLabel(selected.status)} tone={statusBadgeTone(selected)} />
            </View>
            {!hasMapPosition(selected) && (
              <Text style={[typeScale.tiny, styles.locationNotice]}>Chưa đặt vị trí trên bản đồ</Text>
            )}
            <View style={styles.capRow}>
              <View style={styles.capBarWrapper}>
                <ProgressBar
                  value={selected.capacity}
                  label={`Mức đầy ${selected.capacity}%`}
                  tone={capacityTone(selected)}
                />
              </View>
              <Text style={[typeScale.tiny, styles.capPercent]}>{selected.capacity}%</Text>
            </View>
            {selectedExamples ? (
              <Text style={[typeScale.caption, styles.detailExamples]} numberOfLines={2}>
                {getBinGroupLabel(selected.binGroup)}: {selectedExamples}
              </Text>
            ) : null}
            <View style={styles.detailActions}>
              <AppButton
                title="Gửi rác tại đây"
                variant="primary"
                size="sm"
                style={styles.actionBtn}
                onPress={() => navigation.navigate('Submit', { stationId: selected.id })}
              />
              <AppButton
                title="Báo sự cố"
                variant="light"
                size="sm"
                style={styles.actionBtn}
                onPress={() => navigation.navigate('Submit', { stationId: selected.id, focusFeedback: true })}
              />
            </View>
          </View>
        )}

        {/* Danh sách tất cả trạm (theo bộ lọc, có trạng thái trống / đang tải) */}
        {filteredStations.length === 0 ? (
          <DataEmptyState icon="leaf-outline" title="Không có trạm nào" message="Thử đổi bộ lọc." />
        ) : (
          <View style={styles.listSection}>
            {filteredStations.map((s, index) => (
              <Pressable
                key={s.id}
                onPress={() => selectStation(s, true)}
                accessibilityRole="button"
                accessibilityState={{ selected: selected?.id === s.id }}
                style={({ pressed }) => [
                  styles.stationRow,
                  index > 0 && styles.stationRowDivider,
                  selected?.id === s.id && styles.stationRowSelected,
                  pressed && styles.stationRowPressed,
                ]}
              >
                <BinGroupMark group={s.binGroup} size={36} />
                <View style={styles.rowInfo}>
                  {/* M38: cho 2 dòng để tên dài không bị cắt */}
                  <Text style={[typeScale.label, styles.rowName]} numberOfLines={2}>{s.name}</Text>
                  <Text style={[typeScale.caption, styles.rowPlace]} numberOfLines={1}>{s.location}</Text>
                  {!hasMapPosition(s) && (
                    <Text style={[typeScale.tiny, styles.locationNotice]}>Chưa đặt vị trí trên bản đồ</Text>
                  )}
                  <View style={styles.capRowInline}>
                    <View style={styles.capBarSmall}>
                      <ProgressBar
                        value={s.capacity}
                        label={`Mức đầy ${s.capacity}%`}
                        tone={capacityTone(s)}
                      />
                    </View>
                    <Text style={[typeScale.tiny, styles.capPercentSmall]}>{s.capacity}%</Text>
                  </View>
                </View>
                <Badge label={getStationStatusLabel(s.status)} tone={statusBadgeTone(s)} icon={false} />
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  pageContent: { paddingBottom: DEFAULT_BOTTOM_CLEARANCE + 44 },

  filterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    paddingRight: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
  },
  chips: { paddingHorizontal: space.md, gap: space.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 40,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.skySoftEdge,
    backgroundColor: colors.surface,
  },
  chipWithMark: { paddingLeft: 8 },
  chipActive: { backgroundColor: colors.brand, borderColor: colors.brand },
  chipDivider: { width: 1, height: 22, alignSelf: 'center', backgroundColor: colors.lineStrong },
  chipText: { ...typeScale.caption, fontWeight: '600', color: colors.ink2 },
  chipTextActive: { color: colors.onBrand, fontWeight: '700' },

  mapCard: {
    marginHorizontal: space.md,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    borderWidth: 4,
    borderColor: colors.surface,
    borderBottomWidth: 7,
    borderBottomColor: colors.line,
  },
  map: { flex: 1 },

  stationContent: { paddingHorizontal: space.md, paddingTop: space.sm, gap: space.sm },

  detailCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    padding: space.md,
    gap: space.sm,
  },
  detailHeader: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  detailTitleBlock: { flex: 1, minWidth: 0 },
  detailName: { color: colors.ink },
  detailPlace: { color: colors.ink2 },
  locationNotice: { color: colors.warn, fontWeight: '600' },
  capRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  capBarWrapper: { flex: 1 },
  capPercent: { color: colors.ink2, minWidth: 32, textAlign: 'right' },
  detailExamples: { color: colors.ink3 },
  detailActions: { flexDirection: 'row', gap: space.sm },
  actionBtn: { flex: 1 },

  listSection: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    overflow: 'hidden',
  },
  stationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.md,
    paddingVertical: 12,
    minHeight: 64,
  },
  stationRowDivider: { borderTopWidth: 1, borderTopColor: colors.line },
  stationRowSelected: { backgroundColor: colors.skySoft },
  stationRowPressed: { backgroundColor: colors.surfaceSunken },
  rowInfo: { flex: 1, minWidth: 0, gap: 2 },
  rowName: { color: colors.ink },
  rowPlace: { color: colors.ink2 },
  capRowInline: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  capBarSmall: { flex: 1 },
  capPercentSmall: { color: colors.ink3, minWidth: 28, textAlign: 'right' },
});
