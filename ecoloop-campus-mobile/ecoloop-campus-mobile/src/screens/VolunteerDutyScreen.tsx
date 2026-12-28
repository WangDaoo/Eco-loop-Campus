import React, { useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AppButton } from '../components/AppButton';
import { TextInput, Text } from '../components/AppText';
import { Badge } from '../components/Badge';
import type { Tone } from '../components/Badge';
import { Card, SectionHeader } from '../components/Card';
import { DataEmptyState } from '../components/DataEmptyState';
import { InboxButton } from '../components/InboxButton';
import { ListGroup, ListRow } from '../components/List';
import { Screen } from '../components/Screen';
import { UserAvatar } from '../components/UserAvatar';
import { useAppContext } from '../context/AppContext';
import { getPendingDutySubmissions, submissionShortCode } from '../services/scannerFlow';
import {
  getStationStatusLabel,
  isStationAcceptingWaste,
} from '../services/stationPresentation';
import {
  getVolunteerSubmissionStatusLabel,
  getSubmissionStatusTone,
  getWasteTypeDisplayName,
  getWasteUnitDisplayLabel,
} from '../services/submissionPresentation';
import { formatShortDateTime, formatTimeRange } from '../services/dateLabels';
import { colors, radius, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import type { MainTabParamList, QRScanLog, RecyclingSubmission, RootStackParamList } from '../types';

type Nav = NativeStackNavigationProp<RootStackParamList & MainTabParamList>;

function qrResultBadge(result: QRScanLog['result']): { label: string; tone: Tone } {
  switch (result) {
    case 'SUCCESS':
      return { label: 'Hợp lệ', tone: 'success' };
    case 'SUSPECTED_FRAUD':
      return { label: 'Nghi gian lận', tone: 'danger' };
    case 'EXPIRED':
      return { label: 'Hết hạn', tone: 'warning' };
    case 'ALREADY_USED':
      return { label: 'Đã dùng', tone: 'muted' };
    case 'WRONG_STATION':
      return { label: 'Sai trạm', tone: 'warning' };
    case 'INVALID_ROLE':
      return { label: 'Sai vai trò', tone: 'warning' };
    case 'INVALID_TOKEN':
    default:
      return { label: 'QR không hợp lệ', tone: 'danger' };
  }
}

const SHIFT_STATUS_LABEL: Record<string, string> = {
  scheduled: 'Đã phân công',
  checked_in: 'Đang trực',
  completed: 'Đã kết thúc',
  cancelled: 'Đã hủy',
};

const SHIFT_STATUS_TONE: Record<string, Tone> = {
  scheduled: 'info',
  checked_in: 'success',
  completed: 'muted',
  cancelled: 'danger',
};

const TASK_STATUS_LABEL: Record<string, string> = {
  scheduled: 'Được giao',
  in_progress: 'Đang thực hiện',
  completed: 'Hoàn tất',
  cancelled: 'Đã hủy',
};

const TASK_STATUS_TONE: Record<string, Tone> = {
  scheduled: 'info',
  in_progress: 'warning',
  completed: 'success',
  cancelled: 'muted',
};

export default function VolunteerDutyScreen() {
  const navigation = useNavigation<Nav>();
  const {
    avatarOptions,
    currentUser,
    hasLoadedData,
    qrScanLogs,
    stations,
    submissions,
    dutyStationId,
    syncError,
    dutyShifts,
    collectionTasks,
    transitionDutyShift,
    transitionCollectionTask,
    wasteTypes,
  } = useAppContext();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [taskNotes, setTaskNotes] = useState<Record<string, string>>({});
  const [handoverNote, setHandoverNote] = useState('');

  const perform = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await action();
    } catch (error) {
      Alert.alert(
        'Không cập nhật được',
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const activeSubmissions = getPendingDutySubmissions(
    submissions,
    dutyStationId,
  );
  const selectedStation = stations.find((item) => item.id === dutyStationId);

  const activeShift = dutyShifts.find((s) => s.status === 'checked_in');
  const now = Date.now();
  const scheduledShifts = dutyShifts.filter((s) => s.status === 'scheduled');
  const checkableShift = scheduledShifts.find(
    (s) => now >= Date.parse(s.startsAt) && now < Date.parse(s.endsAt),
  );
  const upcomingShift = scheduledShifts
    .filter((s) => Date.parse(s.startsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  const heroShift = activeShift ?? checkableShift ?? upcomingShift;

  const describeWaste = (item: RecyclingSubmission) =>
    `${getWasteTypeDisplayName(wasteTypes, item.wasteTypeId)} · ${item.quantity.toLocaleString('vi-VN')} ${getWasteUnitDisplayLabel(item.unit)}`;

  const recentQrScanLogs = qrScanLogs
    .filter(
      (item) =>
        item.stationId === dutyStationId || item.scannedBy === currentUser.id,
    )
    .slice(0, 5);

  const header = (
    <View style={styles.hero}>
      {/* Hàng chào */}
      <View style={styles.greeting}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở trang cá nhân"
          onPress={() => navigation.navigate('Profile')}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <UserAvatar
            avatarKey={currentUser.avatarKey}
            avatarUrl={currentUser.avatarUrl}
            avatarOptions={avatarOptions}
            size={42}
          />
        </Pressable>
        <View style={styles.greetingText}>
          <Text style={styles.hello}>{currentUser.group || 'Tình nguyện viên'}</Text>
          <Text style={styles.name} numberOfLines={1}>
            {currentUser.name}
          </Text>
        </View>
        <InboxButton onPress={() => navigation.navigate('DailyTools')} />
      </View>

      {/* Thông tin ca trực tình nguyện viên */}
      <View style={styles.shiftBlock}>
        <Text style={styles.shiftBlockLabel}>Ca trực tình nguyện viên</Text>
        {heroShift ? (
          <>
            <Text style={styles.shiftStation} numberOfLines={2}>
              {heroShift.binName ||
                stations.find((s) => s.id === heroShift.binId)?.name ||
                heroShift.binId}
            </Text>
            <Text style={styles.shiftTime}>
              {formatTimeRange(heroShift.startsAt, heroShift.endsAt)}
            </Text>
            {activeShift ? (
              selectedStation && !isStationAcceptingWaste(selectedStation) ? (
                <Text style={styles.shiftWarn}>
                  Trạm đang{' '}
                  {getStationStatusLabel(selectedStation.status).toLowerCase()},
                  sinh viên chưa tạo được mã QR mới.
                </Text>
              ) : (
                <Text style={styles.shiftHint}>
                  Đang trực · {activeSubmissions.length} giao dịch chờ xác nhận
                </Text>
              )
            ) : checkableShift ? (
              <Text style={styles.shiftHint}>
                Check-in ca được phân công để bắt đầu quét QR gửi rác.
              </Text>
            ) : (
              <Text style={styles.shiftHint}>
                Ca bắt đầu lúc {formatShortDateTime(heroShift.startsAt)}
              </Text>
            )}

            {activeShift ? (
              <AppButton
                title="Mở máy quét"
                icon="qr-code-outline"
                variant="light"
                onPress={() => navigation.navigate('Scanner')}
              />
            ) : checkableShift ? (
              <AppButton
                title="Check-in ca trực"
                variant="light"
                icon="log-in-outline"
                disabled={busy}
                onPress={() =>
                  void perform(() =>
                    transitionDutyShift(checkableShift.id, "check-in"),
                  )
                }
              />
            ) : null}
          </>
        ) : (
          <Text style={styles.shiftHint}>
            {hasLoadedData ? 'Chưa được phân công ca trực.' : syncError ? 'Chưa tải được ca trực.' : 'Đang tải ca trực…'}
          </Text>
        )}
      </View>
    </View>
  );

  return (
    <Screen scroll>
      {header}

      {/* Chờ xác nhận */}
      {dutyStationId ? (
        <View style={styles.section}>
          <SectionHeader
            title="Chờ xác nhận"
            hint={activeSubmissions.length > 0 ? 'So mã 6 số với màn hình QR của sinh viên.' : undefined}
          />
          {activeSubmissions.length === 0 ? (
            <Card>
              <Text style={[typeScale.caption, styles.centeredCaption]}>
                Không có giao dịch nào đang chờ tại trạm.
              </Text>
            </Card>
          ) : (
            <ListGroup>
              {activeSubmissions.slice(0, 8).map((item) => (
                <ListRow
                  key={item.id}
                  title={describeWaste(item)}
                  subtitle={`Mã ${submissionShortCode(item.qrToken)} · gửi lúc ${formatShortDateTime(item.createdAt)}`}
                  trailing={
                    <Badge
                      label={getVolunteerSubmissionStatusLabel(item.status)}
                      tone={getSubmissionStatusTone(item.status)}
                    />
                  }
                  onPress={() => navigation.navigate('Scanner', { submissionId: item.id })}
                />
              ))}
            </ListGroup>
          )}
        </View>
      ) : null}

      {/* Ca đã phân công */}
      <View style={styles.section}>
        <SectionHeader title="Ca đã phân công" />
        {dutyShifts.length === 0 ? (
          <DataEmptyState
            icon="calendar-outline"
            title="Chưa được phân công ca trực"
            message="Ca trực sẽ hiển thị ở đây sau khi quản trị viên phân công."
          />
        ) : (
          <>
            {dutyShifts.map((shift) => {
              const station = stations.find((item) => item.id === shift.binId);
              const canCheckIn =
                shift.status === 'scheduled' &&
                now >= Date.parse(shift.startsAt) &&
                now < Date.parse(shift.endsAt);
              const missed = shift.status === 'scheduled' && now >= Date.parse(shift.endsAt);
              const hasShiftAction = (shift.status === 'scheduled' && !missed) || shift.status === 'checked_in';
              return (
                <Card key={shift.id} style={[styles.shiftCard, !hasShiftAction && styles.shiftCardNoGap, shift.status === 'checked_in' && styles.shiftCardActive]}>
                  <View style={styles.shiftCardHead}>
                    <View style={styles.shiftCardInfo}>
                      <Text style={typeScale.bodyStrong}>
                        {shift.binName || station?.name || shift.binId}
                      </Text>
                      <Text style={styles.cardCaption}>
                        {formatTimeRange(shift.startsAt, shift.endsAt)}
                      </Text>
                      {shift.note ? (
                        <Text style={styles.cardCaption}>{shift.note}</Text>
                      ) : null}
                    </View>
                    <Badge
                      label={missed ? 'Đã quá giờ' : SHIFT_STATUS_LABEL[shift.status] ?? shift.status}
                      tone={missed ? 'muted' : SHIFT_STATUS_TONE[shift.status] ?? 'muted'}
                    />
                  </View>
                  {shift.status === 'scheduled' && !missed ? (
                    <AppButton
                      title="Check-in ca trực"
                      variant={canCheckIn ? 'primary' : 'light'}
                      disabled={busy || !canCheckIn}
                      onPress={() =>
                        void perform(() =>
                          transitionDutyShift(shift.id, "check-in"),
                        )
                      }
                    />
                  ) : shift.status === 'checked_in' ? (
                    <>
                      <TextInput
                        accessibilityLabel="Ghi chú kết thúc ca"
                        placeholder="Ghi chú bàn giao ca"
                        value={handoverNote}
                        onChangeText={setHandoverNote}
                        style={styles.noteInput}
                        multiline
                      />
                      <AppButton
                        title="Kết thúc ca"
                        variant="light"
                        disabled={busy}
                        onPress={() => {
                          Alert.alert(
                            'Kết thúc ca trực?',
                            'Hành động này không thể hoàn tác. Ca trực sẽ được đánh dấu hoàn tất.',
                            [
                              { text: 'Để sau', style: 'cancel' },
                              {
                                text: 'Kết thúc ca',
                                style: 'destructive',
                                onPress: () =>
                                  void perform(() =>
                                    transitionDutyShift(shift.id, "check-out", handoverNote),
                                  ),
                              },
                            ]
                          );
                        }}
                      />
                    </>
                  ) : null}
                </Card>
              );
            })}
          </>
        )}
      </View>

      {/* Công việc được giao */}
      <View style={styles.section}>
        <SectionHeader title="Công việc được giao" />
        {collectionTasks.length === 0 ? (
          <DataEmptyState
            icon="clipboard-outline"
            title="Chưa có phiếu công việc"
            message="Công việc được giao sẽ hiển thị ở đây."
          />
        ) : (
          <>
            {collectionTasks.map((task) => {
              const hasTaskAction = task.status === 'scheduled' || task.status === 'in_progress';
              return (
              <Card key={task.id} style={[styles.shiftCard, !hasTaskAction && styles.shiftCardNoGap]}>
                <View style={styles.shiftCardHead}>
                  <View style={styles.shiftCardInfo}>
                    <Text style={typeScale.bodyStrong}>
                      {task.taskType === 'collection' ? 'Thu gom' : 'Bảo trì'} · {task.binName}
                    </Text>
                    <Text style={styles.cardCaption}>
                      Hạn xử lý {formatShortDateTime(task.dueAt)}
                    </Text>
                    {task.note ? (
                      <Text style={styles.cardCaption}>{task.note}</Text>
                    ) : null}
                  </View>
                  <Badge
                    label={TASK_STATUS_LABEL[task.status] ?? task.status}
                    tone={TASK_STATUS_TONE[task.status] ?? 'muted'}
                  />
                </View>
                {task.status === 'scheduled' ? (
                  <AppButton
                    title="Bắt đầu công việc"
                    variant="primary"
                    disabled={busy}
                    onPress={() =>
                      void perform(() =>
                        transitionCollectionTask(task.id, "start"),
                      )
                    }
                  />
                ) : task.status === 'in_progress' ? (
                  <>
                    <TextInput
                      accessibilityLabel={`Kết quả công việc ${task.id}`}
                      placeholder="Kết quả xử lý"
                      value={taskNotes[task.id] || ''}
                      onChangeText={(value) =>
                        setTaskNotes((current) => ({
                          ...current,
                          [task.id]: value,
                        }))
                      }
                      style={styles.noteInput}
                      multiline
                    />
                    <AppButton
                      title="Xác nhận hoàn tất"
                      variant="primary"
                      disabled={busy || !taskNotes[task.id]?.trim()}
                      onPress={() =>
                        void perform(() =>
                          transitionCollectionTask(
                            task.id,
                            "complete",
                            taskNotes[task.id],
                          ),
                        )
                      }
                    />
                  </>
                ) : null}
              </Card>
              );
            })}
          </>
        )}
      </View>

      {/* Trạng thái trạm */}
      {selectedStation ? (
        <View style={styles.section}>
          <SectionHeader title="Trạng thái trạm" />
          <Card>
            <View style={styles.shiftCardHead}>
              <View style={styles.shiftCardInfo}>
                <Text style={typeScale.bodyStrong}>{selectedStation.name}</Text>
                <Text style={styles.cardCaption}>{selectedStation.location}</Text>
              </View>
              <Badge
                label={getStationStatusLabel(selectedStation.status)}
                tone={
                  isStationAcceptingWaste(selectedStation)
                    ? 'success'
                    : selectedStation.status === 'maintenance'
                    ? 'warning'
                    : 'danger'
                }
              />
            </View>
            {!isStationAcceptingWaste(selectedStation) ? (
              <Text style={styles.stationWarnText}>
                Sinh viên tạm thời chưa tạo được mã QR mới tại trạm này.
              </Text>
            ) : null}
          </Card>
        </View>
      ) : null}

      {/* Lượt quét gần đây */}
      <View style={styles.section}>
        <SectionHeader title="Lượt quét gần đây" />
        {recentQrScanLogs.length === 0 ? (
          <DataEmptyState
            icon="scan-outline"
            title="Chưa có lượt quét"
            message="Lịch sử quét QR tại ca trực này sẽ hiện ở đây."
          />
        ) : (
          <ListGroup>
            {recentQrScanLogs.map((log) => {
              const badge = qrResultBadge(log.result);
              const scanned = submissions.find((item) => item.qrToken === log.qrToken);
              return (
                <ListRow
                  key={log.id}
                  title={scanned ? describeWaste(scanned) : `Mã ${submissionShortCode(log.qrToken)}`}
                  subtitle={log.note || (scanned ? `Mã ${submissionShortCode(log.qrToken)}` : undefined)}
                  meta={formatShortDateTime(log.scannedAt)}
                  trailing={<Badge label={badge.label} tone={badge.tone} />}
                  chevron={false}
                />
              );
            })}
          </ListGroup>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Phần đầu: lời chào và thẻ ca trực
  hero: { gap: 16, paddingTop: 4 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingText: { flex: 1, minWidth: 0 },
  hello: { ...typeScale.caption, color: colors.ink2 },
  name: { ...typeScale.heading, fontWeight: '700', color: colors.ink2 },
  pressed: { opacity: 0.7 },
  shiftBlock: {
    gap: 8,
    padding: 18,
    borderRadius: 22,
    backgroundColor: colors.brand,
  },
  shiftBlockLabel: { ...typeScale.label, color: colors.onBrand2 },
  shiftStation: { ...typeScale.title, color: colors.onBrand },
  shiftTime: { ...typeScale.caption, color: colors.onBrand2 },
  shiftHint: { ...typeScale.caption, color: colors.onBrand2 },
  shiftWarn: { ...typeScale.caption, fontWeight: '600', color: colors.warnSoft },
  // Canvas
  section: { gap: 10 },
  centeredCaption: { color: colors.ink3, textAlign: 'center' },
  shiftCard: { gap: 12 },
  // M31: không có khoảng cách thừa ở cuối thẻ khi không có nút hành động.
  shiftCardNoGap: { gap: 0 },
  shiftCardActive: { borderColor: colors.leafStrong },
  shiftCardHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  shiftCardInfo: { flex: 1, minWidth: 0, gap: 4 },
  cardCaption: { ...typeScale.caption, color: colors.ink2 },
  noteInput: {
    borderWidth: 2,
    borderColor: colors.lineStrong,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: TOUCH_TARGET,
    backgroundColor: colors.surface,
    textAlignVertical: 'top',
  },
  stationWarnText: { ...typeScale.caption, color: colors.warn },
});
