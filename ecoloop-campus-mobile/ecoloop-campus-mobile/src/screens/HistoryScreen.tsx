import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { Badge } from '../components/Badge';
import { DataEmptyState } from '../components/DataEmptyState';
import { EmptyState } from '../components/Notice';
import { KeyValue } from '../components/List';
import { RemoteImage } from '../components/RemoteImage';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { Sheet } from '../components/Sheet';
import { useAppContext } from '../context/AppContext';
import { aiClassDisplayName } from '../services/predictionService';
import { getPredictionStatusText, getPredictionStatusTone, getPredictionSubtitle } from '../services/predictionPresentation';
import { formatDate, formatDateTime } from '../services/dateLabels';
import { getSubmissionStatusLabel, getSubmissionStatusTone, getVolunteerSubmissionStatusLabel, getWasteTypeDisplayName, getWasteUnitDisplayLabel } from '../services/submissionPresentation';
import { displaySubmissionStatus, isWaitingForVolunteer, submissionShortCode } from '../services/scannerFlow';
import { buildSubmissionQrPayload } from '../services/qrPayload';
import { getSubmissionExpiryInfo } from '../services/submissionExpiry';
import { isSubmissionQrActive } from '../services/submissionPresentation';
import type { EcoPointTransaction, ProofImage, RecyclingSubmission, RewardRedemption } from '../types';
import { colors, radius, raised } from '../theme/colors';
import { typeScale } from '../theme/typography';

function groupByDay(submissions: RecyclingSubmission[]) {
  const groups: { day: string; items: RecyclingSubmission[] }[] = [];
  const seen = new Map<string, number>();
  for (const item of submissions) {
    const key = formatDate(item.createdAt);
    if (seen.has(key)) {
      groups[seen.get(key)!].items.push(item);
    } else {
      seen.set(key, groups.length);
      groups.push({ day: key, items: [item] });
    }
  }
  return groups;
}

function redemptionStatusLabel(status: RewardRedemption['status']) {
  const labels: Record<RewardRedemption['status'], string> = {
    requested: 'Chờ duyệt',
    pending: 'Chờ quét mã',
    fulfilled: 'Đã hoàn tất',
    expired: 'Mã đã hết hạn',
    cancelled: 'Đã hủy',
    rejected: 'Từ chối',
  };
  return labels[status];
}

type Segment = 'recycle' | 'rewards' | 'ai';
type VolunteerSegment = 'done' | 'waiting';

const STUDENT_SEGMENTS = [
  { id: 'recycle', label: 'Tái chế' },
  { id: 'rewards', label: 'Đổi quà' },
  { id: 'ai', label: 'AI' },
] as const;

// Tình nguyện viên không đổi quà hay gửi rác, nên hai tab kia của sinh viên luôn trống với họ.
const VOLUNTEER_SEGMENTS = [
  { id: 'done', label: 'Đã xử lý' },
  { id: 'waiting', label: 'Đang chờ' },
] as const;

export default function HistoryScreen({ navigation }: any) {
  const {
    aiPredictions,
    currentUser,
    pointTransactions,
    rewardRedemptions,
    submissions,
    stations,
    users,
    wasteTypes,
  } = useAppContext();

  const [segment, setSegment] = useState<Segment>('recycle');
  const [volunteerSegment, setVolunteerSegment] = useState<VolunteerSegment>('done');
  const [selectedSubmission, setSelectedSubmission] = useState<RecyclingSubmission | null>(null);
  /** Lượt sắp khiếu nại, đợi tấm chi tiết đóng hẳn rồi mới chuyển màn để biểu mẫu khiếu nại mở được trên iPhone. */
  const appealSubmissionIdRef = useRef<string | null>(null);
  const [proofPreviewRecord, setProofPreviewRecord] = useState<ProofImage | null>(null);
  const [proofError, setProofError] = useState<Record<string, boolean>>({});
  const [clockNow, setClockNow] = useState(new Date());

  const isStudent = currentUser.role === 'student';
  const submissionStatusLabel = isStudent ? getSubmissionStatusLabel : getVolunteerSubmissionStatusLabel;

  const userSubmissions = useMemo(() =>
    isStudent
      ? submissions.filter(item => item.userId === currentUser.id)
      : submissions.filter(item =>
          volunteerSegment === 'waiting'
            ? isWaitingForVolunteer(item)
            // Mã hết hạn mà chưa ai quét thì không phải việc xác minh của tình nguyện viên.
            : item.verifiedBy === currentUser.id && !isWaitingForVolunteer(item)
        ),
    [submissions, currentUser.id, isStudent, volunteerSegment]
  );

  const userRewardRedemptions = useMemo(
    () => rewardRedemptions.filter(item => item.userId === currentUser.id),
    [rewardRedemptions, currentUser.id]
  );

  const userAiPredictions = useMemo(
    () =>
      isStudent
        ? aiPredictions.filter(item => item.userId === currentUser.id)
        : aiPredictions,
    [aiPredictions, currentUser.id, isStudent]
  );

  // M7b: sắp xếp mới nhất trước trong tab Đổi quà.
  const sortedRedemptions = useMemo(() => {
    return [...userRewardRedemptions].sort(
      (a, b) => new Date(b.requestedAt).getTime() - new Date(a.requestedAt).getTime()
    );
  }, [userRewardRedemptions]);

  // Đồng hồ cho QR trong sheet lịch sử (M17).
  useEffect(() => {
    if (!selectedSubmission) return;
    setClockNow(new Date());
    const timer = setInterval(() => setClockNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, [selectedSubmission?.id]);

  const submissionGroups = useMemo(
    () => groupByDay([...userSubmissions].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())),
    [userSubmissions]
  );

  const openAppeal = () => {
    const submissionId = appealSubmissionIdRef.current;
    appealSubmissionIdRef.current = null;
    if (submissionId) navigation.navigate('DailyTools', { submissionId });
  };

  const getPointsForSubmission = (submissionId: string): EcoPointTransaction | undefined =>
    pointTransactions.find(tx => tx.submissionId === submissionId && tx.type === 'earn');

  return (
    <Screen
      scroll
      title={isStudent ? 'Lịch sử của bạn' : 'Lịch sử xác minh'}
    >
      {isStudent ? (
        <SegmentedControl options={STUDENT_SEGMENTS} value={segment} onChange={setSegment} label="Chọn mục lịch sử" />
      ) : (
        <SegmentedControl options={VOLUNTEER_SEGMENTS} value={volunteerSegment} onChange={setVolunteerSegment} label="Chọn mục lịch sử" />
      )}

      {/* Tab Giao dịch tái chế */}
      {segment === 'recycle' ? (
        userSubmissions.length === 0 ? (
          <DataEmptyState
            icon="leaf-outline"
            mascot="recycle"
            title={isStudent ? 'Chưa có giao dịch tái chế' : volunteerSegment === 'waiting' ? 'Không có lượt nào đang chờ' : 'Chưa xử lý lượt nào'}
            message={isStudent ? 'Mỗi lần nộp rác tái chế sẽ xuất hiện tại đây.' : 'Lượt gửi rác tại trạm bạn trực sẽ hiện ở đây.'}
          />
        ) : (
          <>
            {submissionGroups.map(group => (
              <View key={group.day}>
                <Text style={styles.dayLabel}>{group.day}</Text>
                <View style={styles.listGroup}>
                  {group.items.map((item, idx) => {
                    const station = stations.find(s => s.id === item.binId);
                    const wasteName = getWasteTypeDisplayName(wasteTypes, item.wasteTypeId);
                    const unit = getWasteUnitDisplayLabel(item.unit);
                    const status = displaySubmissionStatus(item);
                    const pointTx = getPointsForSubmission(item.id);
                    return (
                      <Pressable
                        key={item.id}
                        style={({ pressed }) => [
                          styles.listRow,
                          idx > 0 && styles.listRowDivided,
                          pressed && styles.pressed,
                        ]}
                        onPress={() => setSelectedSubmission(item)}
                        accessibilityRole="button"
                        accessibilityLabel={`${wasteName}, ${submissionStatusLabel(status)}`}
                      >
                        <View style={styles.listRowBody}>
                          <Text style={typeScale.bodyStrong} numberOfLines={2}>{wasteName}</Text>
                          <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                            {item.quantity} {unit} · {station?.name ?? item.binId}
                          </Text>
                        </View>
                        <View style={styles.listRowTrailing}>
                          {pointTx ? (
                            <Text style={styles.pointsEarned}>+{pointTx.points} điểm</Text>
                          ) : null}
                          <Badge label={submissionStatusLabel(status)} tone={getSubmissionStatusTone(status)} />
                        </View>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ))}
          </>
        )
      ) : null}

      {/* Tab Yêu cầu đổi thưởng */}
      {segment === 'rewards' ? (
        userRewardRedemptions.length === 0 ? (
          <EmptyState
            icon="gift-outline"
            mascot="wave"
            title="Chưa có yêu cầu đổi thưởng"
            message="Khi bạn đổi quà, yêu cầu sẽ xuất hiện tại đây để theo dõi trạng thái."
          />
        ) : (
          <View style={styles.listGroup}>
            {sortedRedemptions.map((item, idx) => (
              <View
                key={item.id}
                style={[styles.listRow, idx > 0 && styles.listRowDivided]}
              >
                <View style={styles.listRowBody}>
                  <Text style={typeScale.bodyStrong} numberOfLines={2}>{item.rewardLabel}</Text>
                  <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                    {item.costPoints.toLocaleString('vi-VN')} điểm · {formatDate(item.requestedAt)}
                  </Text>
                  {item.adminNote ? (
                    <Text style={[typeScale.caption, { color: colors.ink2 }]}>{item.adminNote}</Text>
                  ) : null}
                </View>
                <Badge label={redemptionStatusLabel(item.status)} tone={
                  item.status === 'fulfilled' ? 'success'
                    : item.status === 'pending' || item.status === 'requested' ? 'info'
                      : 'muted'
                } />
              </View>
            ))}
          </View>
        )
      ) : null}

      {/* Tab Lịch sử AI */}
      {segment === 'ai' ? (
        userAiPredictions.length === 0 ? (
          <DataEmptyState
            icon="eye-outline"
            mascot="recycle"
            title="Chưa có lượt AI nào được lưu"
            message="Nhận diện phế liệu bằng AI sẽ xuất hiện tại đây."
          />
        ) : (
          <>
            <Text style={styles.sectionLabel}>Lịch sử AI</Text>
            <View style={styles.listGroup}>
              {userAiPredictions.map((item, idx) => {
                const station = stations.find(s => s.id === item.binId);
                const tone = getPredictionStatusTone(item.status);
                return (
                  <View key={item.id} style={[styles.listRow, idx > 0 && styles.listRowDivided]}>
                    <View style={styles.listRowBody}>
                      <Text style={typeScale.bodyStrong} numberOfLines={1}>
                        {aiClassDisplayName(item.className)}
                      </Text>
                      <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                        {getPredictionSubtitle(item, station?.name)}
                      </Text>
                      <Text style={[typeScale.tiny, { color: colors.ink3 }]}>
                        {formatDateTime(item.timestamp)}
                      </Text>
                    </View>
                    <Badge label={getPredictionStatusText(item.status)} tone={tone} />
                  </View>
                );
              })}
            </View>
          </>
        )
      ) : null}

      {/* Sheet chi tiết lượt tái chế */}
      <Sheet
        visible={Boolean(selectedSubmission)}
        onClose={() => setSelectedSubmission(null)}
        onClosed={openAppeal}
        title="Chi tiết lượt tái chế"
        footer={
          selectedSubmission &&
          selectedSubmission.userId === currentUser.id &&
          ['REJECTED', 'POINT_CONFIRMED'].includes(selectedSubmission.status) ? (
            <AppButton
              title="Gửi khiếu nại"
              variant="light"
              onPress={() => {
                appealSubmissionIdRef.current = selectedSubmission.id;
                setSelectedSubmission(null);
              }}
            />
          ) : undefined
        }
      >
        {selectedSubmission ? (() => {
          // Dùng tên 'item' để khớp với quy ước chung trong màn hình
          const item = selectedSubmission;
          return (
            <>
              <Badge
                label={submissionStatusLabel(displaySubmissionStatus(item))}
                tone={getSubmissionStatusTone(displaySubmissionStatus(item))}
              />
              {!isStudent ? (
                <KeyValue label="Sinh viên" value={users.find(user => user.id === item.userId)?.name ?? 'Không rõ'} />
              ) : null}
              <KeyValue label="Loại phế liệu" value={getWasteTypeDisplayName(wasteTypes, item.wasteTypeId)} />
              <KeyValue
                label="Số lượng"
                value={`${item.quantity} ${getWasteUnitDisplayLabel(item.unit)}`}
              />
              <KeyValue
                label="Trạm"
                value={stations.find(s => s.id === item.binId)?.name ?? item.binId}
              />
              <KeyValue label="Thời gian" value={formatDateTime(item.createdAt)} />
              {item.actualQuantity != null ? (
                <KeyValue
                  label="Thực tế"
                  value={`${item.actualQuantity} ${getWasteUnitDisplayLabel(item.unit)}`}
                />
              ) : null}
              {item.pointsPerUnitSnapshot != null ? (
                <KeyValue
                  label="Mức điểm áp dụng"
                  value={`${item.pointsPerUnitSnapshot} điểm/${getWasteUnitDisplayLabel(item.unit)}`}
                />
              ) : null}
              {item.volunteerNote ? (
                <KeyValue label="Ghi chú" value={item.volunteerNote} />
              ) : null}
              {item.riskReasons?.length ? (
                <Text style={[typeScale.caption, { color: colors.warn }]}>
                  Giao dịch đã được chuyển kiểm tra bổ sung.
                </Text>
              ) : null}
              {/* M17: QR cho lượt đang chờ xác nhận */}
              {(() => {
                const qrExpiry = getSubmissionExpiryInfo(item.expiredAt, clockNow);
                const isActive = isSubmissionQrActive(item.status) && !qrExpiry.expired;
                if (!isActive && !qrExpiry.expired && item.status !== 'CREATED') return null;
                if (item.status !== 'CREATED' && item.status !== 'QR_SCANNED') return null;
                return (
                  <View style={styles.qrBlock}>
                    {isActive ? (
                      <>
                        <QRCode value={buildSubmissionQrPayload(item)} size={160} backgroundColor="#ffffff" color="#111827" />
                        <Text style={styles.qrShortCode}>
                          Mã đối chiếu: <Text style={styles.qrShortCodeValue}>{submissionShortCode(item.qrToken)}</Text>
                        </Text>
                      </>
                    ) : null}
                    <Text style={[styles.qrExpiry, !isActive && styles.qrExpiryExpired]}>
                      {qrExpiry.expired ? 'Mã QR đã hết hạn' : qrExpiry.label}
                    </Text>
                    {qrExpiry.detail ? <Text style={[typeScale.caption, { color: colors.ink3, textAlign: 'center' }]}>{qrExpiry.detail}</Text> : null}
                  </View>
                );
              })()}
              {/* Ảnh minh chứng */}
              {item.proofImage ? (
                <Pressable
                  style={styles.proofPreviewCard}
                  onPress={() => setProofPreviewRecord(item.proofImage ?? null)}
                  accessibilityRole="button"
                  accessibilityLabel="Xem ảnh minh chứng"
                >
                  {proofError[item.id] ? (
                    <View style={[styles.proofThumbnail, styles.proofErrorPlaceholder]}>
                      <Text style={styles.proofErrorText}>Lỗi</Text>
                    </View>
                  ) : (
                    <RemoteImage
                      uri={item.proofImage.imageUrl}
                      style={styles.proofThumbnail}
                      onError={() => setProofError(prev => ({ ...prev, [item.id]: true }))}
                    />
                  )}
                  <View style={styles.proofCopy}>
                    <Text style={typeScale.bodyStrong}>Ảnh minh chứng</Text>
                    <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                      {proofError[item.id] ? 'Không tải được ảnh' : 'Chạm để xem ảnh xác minh'}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </>
          );
        })() : null}

        {/* Xem ảnh toàn màn hình. Phải nằm trong Sheet: iPhone không mở được hai Modal đặt cạnh nhau. */}
        <Modal
          visible={Boolean(proofPreviewRecord)}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => setProofPreviewRecord(null)}
        >
          <Pressable style={styles.previewOverlay} onPress={() => setProofPreviewRecord(null)}>
            <View style={styles.previewPanel}>
              <Text style={[typeScale.heading, { marginBottom: 10 }]}>Ảnh minh chứng</Text>
              {proofPreviewRecord ? (
                proofError[`viewer_${proofPreviewRecord.imageUrl}`] ? (
                  <View style={[styles.previewImage, styles.previewErrorBox]}>
                    <Text style={styles.previewErrorText}>Không tải được ảnh</Text>
                  </View>
                ) : (
                  <RemoteImage
                    uri={proofPreviewRecord.imageUrl}
                    style={styles.previewImage}
                    resizeMode="contain"
                    onError={() => setProofError(prev => ({ ...prev, [`viewer_${proofPreviewRecord.imageUrl}`]: true }))}
                  />
                )
              ) : null}
              <Text style={[typeScale.caption, { color: colors.ink3, textAlign: 'center', marginTop: 10 }]}>
                Chạm để đóng
              </Text>
            </View>
          </Pressable>
        </Modal>
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  dayLabel: {
    ...typeScale.tiny,
    color: colors.ink3,
    marginBottom: 4,
    marginTop: 4,
  },
  listGroup: {
    backgroundColor: colors.surface,
    ...raised,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    minHeight: 56,
  },
  listRowDivided: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  listRowBody: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  listRowTrailing: {
    alignItems: 'flex-end',
    gap: 4,
    maxWidth: '48%',
  },
  pointsEarned: {
    ...typeScale.tiny,
    color: colors.ok,
    fontWeight: '600',
  },
  pressed: {
    backgroundColor: colors.surfaceSunken,
  },
  sectionLabel: {
    ...typeScale.label,
    color: colors.ink2,
  },
  proofPreviewCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.surfaceSunken,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: 10,
  },
  proofThumbnail: {
    width: 64,
    height: 64,
    borderRadius: radius.sm,
    backgroundColor: colors.skySoft,
  },
  proofErrorPlaceholder: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.warnSoft,
  },
  proofErrorText: {
    ...typeScale.tiny,
    color: colors.warn,
  },
  proofCopy: {
    flex: 1,
    gap: 2,
  },
  previewOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(28, 52, 60, 0.72)',
    padding: 20,
  },
  previewPanel: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
  },
  previewImage: {
    width: '100%',
    height: 360,
    borderRadius: radius.md,
    backgroundColor: colors.skySoft,
  },
  previewErrorBox: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.warnSoft,
  },
  previewErrorText: {
    ...typeScale.body,
    color: colors.warn,
  },
  // M17: QR trong sheet lịch sử
  qrBlock: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  qrShortCode: {
    ...typeScale.caption,
    color: colors.ink2,
  },
  qrShortCodeValue: {
    ...typeScale.bodyStrong,
    color: colors.ink,
    letterSpacing: 2,
  },
  qrExpiry: {
    ...typeScale.bodyStrong,
    color: colors.ok,
    textAlign: 'center',
  },
  qrExpiryExpired: {
    color: colors.warn,
  },
});
