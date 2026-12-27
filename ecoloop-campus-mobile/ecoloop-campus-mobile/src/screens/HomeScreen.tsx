import React, { useState } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppButton, IconName } from '../components/AppButton';
import { Strong, Text } from '../components/AppText';
import { Badge } from '../components/Badge';
import { Card, SectionHeader } from '../components/Card';
import { DataEmptyState } from '../components/DataEmptyState';
import { InboxButton } from '../components/InboxButton';
import { ListGroup } from '../components/List';
import { Screen } from '../components/Screen';
import { ProgressBar } from '../components/SegmentedControl';
import { UserAvatar } from '../components/UserAvatar';
import { useAppContext } from '../context/AppContext';
import { MainTabParamList, Mission, RecyclingSubmission, Reward, RootStackParamList } from '../types';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { getRedeemableRewards, isRewardOutOfStock } from '../services/rewardFlow';
import { getSubmissionExpiryInfo } from '../services/submissionExpiry';
import {
  getSubmissionStatusLabel,
  getSubmissionStatusTone,
  getWasteTypeDisplayName,
  getWasteUnitDisplayLabel,
  isSubmissionQrActive,
} from '../services/submissionPresentation';

type Props = NativeStackScreenProps<RootStackParamList & MainTabParamList, 'Home'>;

const OPEN_STATUSES = ['CREATED', 'QR_SCANNED', 'PENDING_REVIEW', 'POINT_PENDING'];
const MISSION_PREVIEW = 4;

const formatPoints = (value: number) => value.toLocaleString('vi-VN');

/** Lượt còn đang chờ xử lý. Mã QR quá hạn mà chưa ai quét thì không còn dùng được nên bỏ qua. */
function isStillOpen(item: RecyclingSubmission) {
  if (!OPEN_STATUSES.includes(item.status)) return false;
  return !isSubmissionQrActive(item.status) || !getSubmissionExpiryInfo(item.expiredAt).expired;
}

/** Phần quà gần nhất với số điểm hiện có, để người dùng biết mình đang tích điểm cho cái gì. */
function describeNextReward(rewards: Reward[], points: number) {
  const available = getRedeemableRewards(rewards).filter(reward => !isRewardOutOfStock(reward));
  const affordable = available.filter(reward => reward.costPoints <= points);
  if (affordable.length) return { text: `Bạn đủ điểm đổi ${affordable.length} phần quà.`, percent: 100 };
  const next = [...available].sort((a, b) => a.costPoints - b.costPoints)[0];
  if (!next) return undefined;
  return {
    text: `Còn ${formatPoints(next.costPoints - points)} điểm để đổi ${next.title}.`,
    percent: (points / next.costPoints) * 100,
  };
}

export default function HomeScreen({ navigation }: Props) {
  const { avatarOptions, currentUser, points, missions, rewards, stations, submissions, wasteTypes } = useAppContext();
  const [showAllMissions, setShowAllMissions] = useState(false);

  const openSubmissions = submissions.filter(item => item.userId === currentUser.id && isStillOpen(item));
  const nextReward = describeNextReward(rewards, points);
  const orderedMissions = [...missions].sort((a, b) => Number(a.completed) - Number(b.completed));
  const visibleMissions = showAllMissions ? orderedMissions : orderedMissions.slice(0, MISSION_PREVIEW);

  const openMission = ({ id, title, actionLabel }: Mission) => {
    const key = `${id} ${title} ${actionLabel}`.toLowerCase();
    if (key.includes('phản hồi') || key.includes('feedback')) {
      navigation.navigate('Submit', { focusFeedback: true });
    } else if (key.includes('đổi quà') || key.includes('đổi thưởng') || key.includes('redeem')) {
      navigation.navigate('Rewards');
    } else {
      navigation.navigate('Submit');
    }
  };

  const hero = (
    <View style={styles.hero}>
      <View style={styles.greeting}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mở trang cá nhân"
          onPress={() => navigation.navigate('Profile')}
          style={({ pressed }) => pressed && styles.pressed}
        >
          <UserAvatar avatarKey={currentUser.avatarKey} avatarUrl={currentUser.avatarUrl} avatarOptions={avatarOptions} size={42} />
        </Pressable>
        <View style={styles.greetingText}>
          <Text style={styles.hello}>Xin chào,</Text>
          <Text style={styles.name} numberOfLines={1}>{currentUser.name}</Text>
        </View>
        <InboxButton onForest onPress={() => navigation.navigate('DailyTools')} />
      </View>

      <View>
        <Text style={styles.pointsLabel}>Ví Ecopoint</Text>
        <View style={styles.pointsRow} accessible accessibilityLabel={`${formatPoints(points)} điểm`}>
          <Text style={styles.points}>{formatPoints(points)}</Text>
          <Text style={styles.pointsUnit}>điểm</Text>
        </View>
        {nextReward ? (
          <>
            {nextReward.percent < 100 ? (
              <View style={styles.goalTrack}>
                <View style={[styles.goalFill, { width: `${Math.max(2, nextReward.percent)}%` }]} />
              </View>
            ) : null}
            <Text style={styles.goalText}>{nextReward.text}</Text>
          </>
        ) : null}
      </View>

      <View style={styles.heroActions}>
        <AppButton title="Gửi rác" icon="camera-outline" variant="lime" style={styles.grow} onPress={() => navigation.navigate('Submit')} />
        <AppButton title="Đổi quà" icon="gift-outline" variant="onForest" style={styles.grow} onPress={() => navigation.navigate('Rewards')} />
      </View>
    </View>
  );

  return (
    <Screen scroll tone="forest" hero={hero}>
      {openSubmissions[0] ? (
        <OpenSubmissionCard
          submission={openSubmissions[0]}
          wasteName={getWasteTypeDisplayName(wasteTypes, openSubmissions[0].wasteTypeId)}
          stationName={stations.find(station => station.id === openSubmissions[0].binId)?.name ?? openSubmissions[0].binId}
          otherCount={openSubmissions.length - 1}
          onOpenQr={() => navigation.navigate('Submit')}
          onOpenHistory={() => navigation.navigate('History')}
        />
      ) : null}

      <View style={styles.shortcuts}>
        <Shortcut icon="time-outline" label="Lịch sử" onPress={() => navigation.navigate('History')} />
        <Shortcut icon="people-outline" label="Chiến dịch" onPress={() => navigation.navigate('Engagement')} />
        <Shortcut icon="podium-outline" label="Xếp hạng" onPress={() => navigation.navigate('Leaderboard')} />
        <Shortcut icon="chatbox-ellipses-outline" label="Phản hồi" onPress={() => navigation.navigate('Submit', { focusFeedback: true })} />
      </View>

      <View style={styles.section}>
        <SectionHeader
          title="Nhiệm vụ"
          hint="Tự cộng khi lượt gửi được xác nhận hoặc bạn gửi phản hồi."
          actionLabel={
            orderedMissions.length > MISSION_PREVIEW ? (showAllMissions ? 'Thu gọn' : `Tất cả (${orderedMissions.length})`) : undefined
          }
          onAction={() => setShowAllMissions(value => !value)}
        />
        <ListGroup>
          {visibleMissions.length ? (
            visibleMissions.map(mission => <MissionRow key={mission.id} mission={mission} onPress={() => openMission(mission)} />)
          ) : (
            <DataEmptyState icon="flag-outline" title="Chưa có nhiệm vụ" message="Nhiệm vụ mới sẽ hiện ở đây khi nhà trường mở." />
          )}
        </ListGroup>
      </View>
    </Screen>
  );
}

function OpenSubmissionCard({
  submission,
  wasteName,
  stationName,
  otherCount,
  onOpenQr,
  onOpenHistory,
}: {
  submission: RecyclingSubmission;
  wasteName: string;
  stationName: string;
  otherCount: number;
  onOpenQr: () => void;
  onOpenHistory: () => void;
}) {
  const qrActive = isSubmissionQrActive(submission.status);
  return (
    <Card>
      <View style={styles.openHead}>
        <Text style={[typeScale.label, styles.openTitle]}>Lượt gửi đang chờ</Text>
        <Badge label={getSubmissionStatusLabel(submission.status)} tone={getSubmissionStatusTone(submission.status)} />
      </View>
      <View>
        <Text style={typeScale.bodyStrong}>
          {wasteName} · {submission.quantity} {getWasteUnitDisplayLabel(submission.unit)}
        </Text>
        <Text style={styles.secondary}>{stationName}</Text>
        {qrActive ? <Text style={styles.secondary}>Mã QR: <Strong>{getSubmissionExpiryInfo(submission.expiredAt).label.toLowerCase()}</Strong></Text> : null}
      </View>
      <View style={styles.openActions}>
        {qrActive ? <AppButton title="Mở mã QR" icon="qr-code-outline" size="sm" onPress={onOpenQr} /> : null}
        <AppButton
          title={otherCount > 0 ? `Xem cả ${otherCount + 1} lượt` : 'Xem lịch sử'}
          variant="light"
          size="sm"
          onPress={onOpenHistory}
        />
      </View>
    </Card>
  );
}

function Shortcut({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => [styles.shortcut, pressed && styles.shortcutPressed]}>
      <Ionicons name={icon} size={22} color={colors.forest600} />
      <Text style={styles.shortcutLabel} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function MissionRow({ mission, onPress }: { mission: Mission; onPress: () => void }) {
  const { completed, current, description, progressUnit, rewardPoints, target, title, actionLabel } = mission;
  const unit = progressUnit ? ` ${progressUnit}` : '';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}, thưởng ${rewardPoints} điểm, ${completed ? 'đã hoàn thành' : `đạt ${current} trên ${target}${unit}`}`}
      accessibilityHint={completed ? undefined : actionLabel}
      accessibilityState={{ disabled: completed }}
      disabled={completed}
      onPress={onPress}
      style={({ pressed }) => [styles.mission, pressed && styles.missionPressed]}
    >
      <View style={styles.missionHead}>
        <Text style={[typeScale.label, styles.missionTitle, completed && styles.missionDone]}>{title}</Text>
        {completed ? <Badge label="Hoàn thành" tone="success" /> : <Text style={styles.missionReward}>+{rewardPoints} điểm</Text>}
      </View>
      {completed ? null : <Text style={styles.secondary}>{description}</Text>}
      {!completed && target > 1 ? (
        <View style={styles.missionProgress}>
          <View style={styles.grow}>
            <ProgressBar value={(current / target) * 100} label={`Tiến độ ${title}`} />
          </View>
          <Text style={styles.missionCount}>{current}/{target}{unit}</Text>
        </View>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  pressed: { opacity: 0.7 },
  hero: { gap: 20, paddingTop: 4 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  greetingText: { flex: 1, minWidth: 0 },
  hello: { ...typeScale.caption, color: colors.onForest2 },
  name: { ...typeScale.heading, color: colors.onForest },
  pointsLabel: { ...typeScale.label, color: colors.onForest2 },
  points: { fontSize: 42, lineHeight: 54, fontWeight: '700', color: colors.onForest, fontVariant: ['tabular-nums'] },
  pointsRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  pointsUnit: { ...typeScale.heading, fontWeight: '500', color: colors.onForest2 },
  goalTrack: { height: 6, borderRadius: 3, backgroundColor: colors.forest700, overflow: 'hidden', marginTop: 6 },
  goalFill: { height: '100%', borderRadius: 3, backgroundColor: colors.lime },
  goalText: { ...typeScale.caption, color: colors.onForest2, marginTop: 6 },
  heroActions: { flexDirection: 'row', gap: 10 },
  section: { gap: 10 },
  secondary: { ...typeScale.caption, color: colors.ink2 },
  openHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  openTitle: { color: colors.ink2, flexShrink: 1 },
  openActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  shortcuts: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 6,
  },
  shortcut: { flex: 1, minHeight: 68, alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: radius.sm },
  shortcutPressed: { backgroundColor: colors.forest100 },
  shortcutLabel: { ...typeScale.tiny, color: colors.ink },
  mission: { gap: 4, paddingHorizontal: 14, paddingVertical: 12 },
  missionPressed: { backgroundColor: colors.surfaceSunken },
  missionHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 },
  missionTitle: { flex: 1, fontWeight: '600' },
  missionDone: { color: colors.ink3 },
  missionReward: { ...typeScale.caption, fontWeight: '600', color: colors.forest600 },
  missionProgress: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 },
  missionCount: { ...typeScale.tiny, color: colors.ink2, fontVariant: ['tabular-nums'] },
});
