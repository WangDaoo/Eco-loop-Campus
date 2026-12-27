import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import QRCode from 'react-native-qrcode-svg';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { Badge } from '../components/Badge';
import type { Tone } from '../components/Badge';
import { DataEmptyState } from '../components/DataEmptyState';
import { KeyValue } from '../components/List';
import { Notice } from '../components/Notice';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { Sheet } from '../components/Sheet';
import { useToast } from '../components/Toast';
import { useAppContext } from '../context/AppContext';
import { getRedeemBlockReason, getRedeemableRewards, getRedemptionDisplayStatus, isRewardOutOfStock } from '../services/rewardFlow';
import { Reward, RewardRedemption } from '../types';
import { formatDate } from '../services/dateLabels';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function redemptionStatusLabel(status: RewardRedemption['status']) {
  const labels: Record<RewardRedemption['status'], string> = {
    requested: 'Chờ duyệt',
    pending: 'Chờ quét mã',
    fulfilled: 'Đã hoàn tất',
    expired: 'Mã đã hết hạn',
    cancelled: 'Đã hủy',
    rejected: 'Từ chối'
  };
  return labels[status];
}

function redemptionStatusTone(status: RewardRedemption['status']): Tone {
  if (status === 'fulfilled') return 'success';
  if (status === 'pending' || status === 'requested') return 'info';
  return 'muted';
}

type Segment = 'catalogue' | 'my-codes';

export default function RewardsScreen() {
  const { points, rewards, rewardRedemptions, requestReward, cancelRewardRedemption } = useAppContext();
  const { showToast } = useToast();
  const [segment, setSegment] = useState<Segment>('catalogue');
  const [selectedVoucher, setSelectedVoucher] = useState<Reward | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [redeeming, setRedeeming] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const redeemingRef = useRef(false);
  const cancellingRef = useRef(false);
  const redeemableRewards = useMemo(() => getRedeemableRewards(rewards), [rewards]);

  const activeRedemption = rewardRedemptions.find(item =>
    (item.status === 'pending' || item.status === 'requested') && item.qrToken && item.expiresAt && item.expiresAt.getTime() > now
  );
  const secondsLeft = activeRedemption?.expiresAt
    ? Math.max(0, Math.ceil((activeRedemption.expiresAt.getTime() - now) / 1000))
    : 0;

  useEffect(() => {
    if (!activeRedemption) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [activeRedemption?.id]);

  const activeCodeCount = rewardRedemptions.filter(
    item => item.status === 'pending' || item.status === 'requested'
  ).length;

  const sortedRedemptions = useMemo(() => {
    const active = rewardRedemptions.filter(item => item.status === 'pending' || item.status === 'requested');
    const other = rewardRedemptions.filter(item => item.status !== 'pending' && item.status !== 'requested');
    return [...active, ...other];
  }, [rewardRedemptions]);

  const redeem = async (reward: Reward) => {
    if (redeemingRef.current) return;
    if (activeRedemption) {
      Alert.alert('Đang có mã đổi thưởng', 'Dùng hoặc hủy mã đổi thưởng hiện tại trước khi đổi quà mới.');
      return;
    }
    if (isRewardOutOfStock(reward)) {
      Alert.alert('Không thể đổi quà', 'Phần thưởng này đã hết hàng.');
      return;
    }
    if (reward.costPoints > points) {
      Alert.alert('Không thể đổi quà', `Bạn cần thêm ${reward.costPoints - points} Ecopoint.`);
      return;
    }
    redeemingRef.current = true;
    setRedeeming(true);
    try {
      const ok = await requestReward(reward);
      if (ok) {
        setSelectedVoucher(null);
        // Đóng sheet trước rồi mới hiện thông báo
        setTimeout(() => showToast('Đã tạo mã đổi thưởng. Đưa mã QR cho tình nguyện viên quét.'), 300);
        setSegment('my-codes');
      } else {
        Alert.alert('Không thể tạo mã', 'Bạn cần đăng nhập và đủ Ecopoint để đổi phần thưởng này.');
      }
    } catch (error) {
      Alert.alert('Không thể tạo mã', messageOf(error));
    } finally {
      redeemingRef.current = false;
      setRedeeming(false);
    }
  };

  const cancelRedemption = async (redemptionId: string) => {
    if (cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelling(true);
    try {
      await cancelRewardRedemption(redemptionId);
      Alert.alert('Mã đổi thưởng đã được hủy', 'Bạn có thể tạo mã đổi thưởng mới.');
    } catch (error) {
      Alert.alert('Không thể hủy mã', messageOf(error) || 'Mã này có thể đã được xử lý hoặc hết hạn.');
    } finally {
      cancellingRef.current = false;
      setCancelling(false);
    }
  };

  const cancelActiveRedemption = () => {
    if (!activeRedemption || cancellingRef.current) return;
    const redemptionId = activeRedemption.id;
    Alert.alert(
      'Hủy mã đổi thưởng?',
      'Mã QR hiện tại sẽ không dùng được nữa. Điểm của bạn không bị trừ.',
      [
        { text: 'Giữ mã', style: 'cancel' },
        { text: 'Hủy mã', style: 'destructive', onPress: () => void cancelRedemption(redemptionId) },
      ]
    );
  };

  const selectedBlockReason = selectedVoucher
    ? getRedeemBlockReason(selectedVoucher, { points, hasActiveCode: Boolean(activeRedemption) })
    : '';
  const selectedBlockMessage =
    selectedBlockReason === 'active-code'
      ? 'Bạn đang có một mã đổi thưởng chưa dùng. Dùng hoặc hủy mã đó trước khi đổi quà mới.'
      : selectedBlockReason === 'out-of-stock'
        ? 'Phần thưởng này đã hết hàng.'
        : selectedBlockReason === 'not-enough-points' && selectedVoucher
          ? `Bạn cần thêm ${(selectedVoucher.costPoints - points).toLocaleString('vi-VN')} Ecopoint để đổi quà này.`
          : '';

  const segmentOptions = [
    { id: 'catalogue' as Segment, label: 'Quà' },
    { id: 'my-codes' as Segment, label: 'Mã của tôi', count: activeCodeCount || undefined },
  ] as const;

  return (
    <Screen
      title="Đổi quà"
      scroll
    >
      {/* Số dư ví hiển thị trên cùng */}
      <View style={styles.balanceRow}>
        <Ionicons name="wallet-outline" size={18} color={colors.forest600} />
        <Text style={styles.balanceLabel}>Ví Ecopoint</Text>
        <View style={styles.balanceSpacer} />
        <View style={styles.balanceValueRow} accessible accessibilityLabel={`${points.toLocaleString('vi-VN')} điểm`}>
          <Text style={styles.balanceNumber}>{points.toLocaleString('vi-VN')}</Text>
          <Text style={styles.balanceUnit}>điểm</Text>
        </View>
      </View>

      <SegmentedControl
        options={segmentOptions}
        value={segment}
        onChange={setSegment}
        label="Chọn mục hiển thị"
      />

      {segment === 'catalogue' ? (
        redeemableRewards.length === 0 ? (
          <DataEmptyState
            icon="gift-outline"
            title="Chưa có quà tặng nào"
            message="Danh sách quà đang được cập nhật. Hãy quay lại sau."
          />
        ) : (
          <View style={styles.grid}>
            {redeemableRewards.map(reward => {
              const soldOut = isRewardOutOfStock(reward);
              const canAfford = reward.costPoints <= points;
              const needMore = reward.costPoints - points;
              return (
                <Pressable
                  key={reward.id}
                  style={({ pressed }) => [
                    styles.rewardCard,
                    soldOut && styles.rewardCardDim,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => setSelectedVoucher(reward)}
                  accessibilityRole="button"
                  accessibilityLabel={`${reward.title}, ${reward.costPoints.toLocaleString('vi-VN')} điểm`}
                >
                  <View style={styles.rewardCardIcon}>
                    <Ionicons name="gift-outline" size={20} color={colors.forest600} />
                  </View>
                  <Text style={styles.rewardCardTitle} numberOfLines={2}>{reward.title}</Text>
                  {reward.categoryName ? (
                    <Text style={styles.rewardCardCategory} numberOfLines={1}>{reward.categoryName}</Text>
                  ) : null}
                  <Text style={styles.rewardCardDesc} numberOfLines={2}>{reward.description}</Text>
                  <View style={styles.rewardCardFooter}>
                    <Text style={styles.rewardCardCost}>{reward.costPoints.toLocaleString('vi-VN')} điểm</Text>
                  </View>
                  {soldOut ? (
                    <Text style={styles.rewardCardSoldOut}>Hết hàng</Text>
                  ) : typeof reward.stock === 'number' ? (
                    <Text style={styles.rewardCardStock}>Còn {reward.stock.toLocaleString('vi-VN')}</Text>
                  ) : null}
                  {!soldOut && !canAfford ? (
                    <Text style={styles.rewardCardNeedMore}>Cần thêm {needMore.toLocaleString('vi-VN')} điểm</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        )
      ) : (
        rewardRedemptions.length === 0 ? (
          <View style={styles.myCodEmptyState}>
            <Ionicons name="gift-outline" size={24} color={colors.forest600} />
            <Text style={[typeScale.bodyStrong, styles.textCenter]}>Chưa có mã nào</Text>
            <Text style={[typeScale.caption, styles.textCenter, { color: colors.ink3 }]}>
              Đổi quà trong mục "Quà" để nhận mã đổi thưởng.
            </Text>
          </View>
        ) : (
          <>
            {activeRedemption ? (
              <View style={styles.activeQrBlock}>
                <View style={styles.activeQrHeader}>
                  <Ionicons name="qr-code-outline" size={18} color={colors.forest600} />
                  <Text style={typeScale.bodyStrong}>{activeRedemption.rewardLabel}</Text>
                </View>
                <View style={styles.activeQrCenter}>
                  <QRCode
                    value={JSON.stringify({
                      type: 'eco-loop-reward-redemption',
                      version: 1,
                      qrToken: activeRedemption.qrToken,
                    })}
                    size={180}
                  />
                </View>
                <Text style={styles.qrTimerLabel}>
                  Còn {Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, '0')}
                </Text>
                <Text style={[typeScale.caption, { color: colors.ink3, textAlign: 'center' }]}>
                  Đưa mã này cho tình nguyện viên quét. Điểm chỉ bị trừ sau khi xác nhận.
                </Text>
                <AppButton
                  title="Hủy mã"
                  variant="danger"
                  disabled={cancelling}
                  onPress={cancelActiveRedemption}
                />
              </View>
            ) : null}
            {/* Danh sách Yêu cầu đổi thưởng */}
            <Text style={styles.sectionLabel}>Yêu cầu đổi thưởng</Text>
            <View style={styles.redemptionList}>
              {sortedRedemptions.map(item => {
                const displayStatus = getRedemptionDisplayStatus(item, now);
                return (
                  <View key={item.id} style={styles.redemptionRow}>
                    <View style={styles.redemptionRowLeft}>
                      <Text style={styles.redemptionLabel} numberOfLines={1}>{item.rewardLabel}</Text>
                      <Text style={styles.redemptionMeta}>
                        {item.costPoints.toLocaleString('vi-VN')} điểm · {formatDate(item.requestedAt)}
                      </Text>
                    </View>
                    <Badge label={redemptionStatusLabel(displayStatus)} tone={redemptionStatusTone(displayStatus)} />
                  </View>
                );
              })}
            </View>
          </>
        )
      )}

      {/* Sheet chi tiết quà để đổi */}
      <Sheet
        visible={Boolean(selectedVoucher)}
        onClose={() => setSelectedVoucher(null)}
        title="Chi tiết quà"
        footer={
          selectedVoucher ? (
            <>
              {selectedBlockMessage ? (
                <Notice tone="warning" title={selectedBlockMessage} />
              ) : null}
              <AppButton
                title="Đổi"
                onPress={() => void redeem(selectedVoucher)}
                disabled={Boolean(selectedBlockReason) || redeeming}
                loading={redeeming}
              />
            </>
          ) : undefined
        }
      >
        {selectedVoucher ? (
          <>
            <View style={styles.sheetIconRow}>
              <View style={styles.sheetIcon}>
                <Ionicons name="gift-outline" size={28} color={colors.forest600} />
              </View>
              <View style={styles.sheetTitleBlock}>
                <Text style={typeScale.heading}>{selectedVoucher.title}</Text>
                {selectedVoucher.categoryName ? (
                  <Text style={[typeScale.caption, { color: colors.ink3 }]}>{selectedVoucher.categoryName}</Text>
                ) : null}
              </View>
            </View>
            {selectedVoucher.description ? (
              <Text style={[typeScale.caption, { color: colors.ink2 }]}>{selectedVoucher.description}</Text>
            ) : null}
            <View style={styles.sheetDetails}>
              <KeyValue label="Điểm cần" value={`${selectedVoucher.costPoints.toLocaleString('vi-VN')} điểm`} />
              <KeyValue label="Số dư hiện tại" value={`${points.toLocaleString('vi-VN')} điểm`} />
              {!isRewardOutOfStock(selectedVoucher) && selectedVoucher.costPoints <= points ? (
                <KeyValue
                  label="Số dư sau khi đổi"
                  value={`${(points - selectedVoucher.costPoints).toLocaleString('vi-VN')} điểm`}
                />
              ) : null}
              {typeof selectedVoucher.stock === 'number' ? (
                <KeyValue
                  label="Còn lại"
                  value={
                    isRewardOutOfStock(selectedVoucher)
                      ? 'Hết hàng'
                      : `${selectedVoucher.stock.toLocaleString('vi-VN')} phần`
                  }
                />
              ) : null}
            </View>
          </>
        ) : null}
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  balanceLabel: {
    ...typeScale.label,
    color: colors.ink2,
  },
  balanceSpacer: {
    flex: 1,
  },
  balanceValueRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
  balanceNumber: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: '700',
    color: colors.ink,
  },
  balanceUnit: {
    ...typeScale.caption,
    color: colors.ink3,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  rewardCard: {
    width: '48%',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: 12,
    gap: 4,
  },
  rewardCardDim: {
    opacity: 0.5,
  },
  rewardCardIcon: {
    width: 36,
    height: 36,
    borderRadius: radius.sm,
    backgroundColor: colors.forest100,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  rewardCardTitle: {
    ...typeScale.bodyStrong,
  },
  rewardCardCategory: {
    ...typeScale.tiny,
    color: colors.forest600,
  },
  rewardCardDesc: {
    ...typeScale.caption,
    color: colors.ink3,
  },
  rewardCardFooter: {
    marginTop: 'auto',
    paddingTop: 4,
  },
  rewardCardCost: {
    ...typeScale.label,
    fontWeight: '600',
    color: colors.ink,
  },
  rewardCardSoldOut: {
    ...typeScale.tiny,
    color: colors.danger,
  },
  rewardCardStock: {
    ...typeScale.tiny,
    color: colors.ok,
  },
  rewardCardNeedMore: {
    ...typeScale.tiny,
    color: colors.warn,
  },
  pressed: {
    opacity: 0.75,
  },
  myCodEmptyState: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 32,
  },
  textCenter: {
    textAlign: 'center',
  },
  activeQrBlock: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: 16,
    gap: 12,
    alignItems: 'center',
  },
  activeQrHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    alignSelf: 'stretch',
  },
  activeQrCenter: {
    padding: 12,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
  },
  qrTimerLabel: {
    fontSize: 28,
    lineHeight: 36,
    fontWeight: '700',
    color: colors.ink,
  },
  sectionLabel: {
    ...typeScale.label,
    color: colors.ink2,
    marginTop: 4,
  },
  redemptionList: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  redemptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  redemptionRowLeft: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  redemptionLabel: {
    ...typeScale.label,
    fontWeight: '600',
  },
  redemptionMeta: {
    ...typeScale.tiny,
    color: colors.ink3,
  },
  sheetIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  sheetIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: colors.forest100,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sheetDetails: {
    backgroundColor: colors.surfaceSunken,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.md,
    padding: 12,
    gap: 10,
  },
});
