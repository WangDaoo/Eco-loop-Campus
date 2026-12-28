import React, { useMemo } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { Badge } from '../components/Badge';
import { Card } from '../components/Card';
import { ListGroup } from '../components/List';
import { EmptyState } from '../components/Notice';
import { Screen } from '../components/Screen';
import { Text } from '../components/AppText';
import { UserAvatar } from '../components/UserAvatar';
import { useAppContext } from '../context/AppContext';
import { selectLeaderboardUsers } from '../services/leaderboard';
import { RootStackParamList } from '../types';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';

type Props = NativeStackScreenProps<RootStackParamList, 'Leaderboard'>;

const hasGreenStudentBadge = (user: any) => Boolean(user?.hasGreenStudentBadge || user?.badges?.includes?.('green_student'));

export default function LeaderboardScreen(_: Props) {
  const { users, currentUser, avatarOptions } = useAppContext();
  const rows = selectLeaderboardUsers(users, 20);

  // Hạng và điểm của sinh viên đang đăng nhập trong toàn bộ bảng xếp hạng
  const { ownRank, pointsToNextRank, rankedCount } = useMemo(() => {
    const full = selectLeaderboardUsers(users, Number.MAX_SAFE_INTEGER);
    const mine = full.find(r => r.id === currentUser.id);
    if (!mine) return { ownRank: null, pointsToNextRank: null, rankedCount: full.length };
    const above = mine.rank > 1 ? full.find(r => r.rank === mine.rank - 1) : null;
    return {
      ownRank: mine,
      pointsToNextRank: above ? above.points - mine.points : null,
      rankedCount: full.length,
    };
  }, [users, currentUser.id]);

  return (
    <Screen scroll title="Bảng xếp hạng" subtitle="Theo Ecopoint đang có">
      {/* Vị trí của người dùng hiện tại */}
      {ownRank ? (
        <Card style={styles.ownCard}>
          <View style={styles.ownRow}>
            <View style={styles.ownText}>
              <Text style={styles.ownLabel}>Vị trí của bạn</Text>
              <Text style={styles.ownRankText}>
                Hạng {ownRank.rank}
                <Text style={styles.ownTotal}> / {rankedCount} sinh viên</Text>
              </Text>
            </View>
            <Text style={styles.ownPoints}>{ownRank.points.toLocaleString('vi-VN')} điểm</Text>
          </View>
          <Text style={styles.pointsHint}>
            {pointsToNextRank === null
              ? 'Bạn đang dẫn đầu bảng xếp hạng.'
              : pointsToNextRank > 0
                ? `Còn ${pointsToNextRank.toLocaleString('vi-VN')} điểm để bằng hạng ${ownRank.rank - 1}.`
                : `Bạn đang bằng điểm hạng ${ownRank.rank - 1}.`}
          </Text>
        </Card>
      ) : null}

      {/* Top 20 */}
      {rows.length === 0 ? (
        <EmptyState
          icon="podium-outline"
          mascot="wave"
          title="Chưa có dữ liệu xếp hạng"
          message="Danh sách sẽ hiện khi sinh viên bắt đầu gửi rác và tích điểm."
        />
      ) : (
        <ListGroup>
          {rows.map(row => {
            const sourceUser = users.find(item => item.id === row.id);
            const isCurrentUser = row.id === currentUser.id;

            return (
              <View
                key={row.id}
                accessible
                accessibilityLabel={`Hạng ${row.rank}, ${row.name}${isCurrentUser ? ' (bạn)' : ''}, ${row.displayMeta}, ${row.points.toLocaleString('vi-VN')} điểm`}
                style={[styles.row, isCurrentUser && styles.currentUserRow]}
              >
                <View style={[styles.rank, row.rank === 1 && styles.top, row.rank === 2 && styles.second, row.rank === 3 && styles.third]}>
                  <Text style={[styles.rankText, row.rank <= 3 && styles.medalText]}>{row.rank}</Text>
                </View>
                <UserAvatar avatarKey={sourceUser?.avatarKey} avatarUrl={sourceUser?.avatarUrl} avatarOptions={avatarOptions} size={40} />
                <View style={styles.rowBody}>
                  <View style={styles.nameRow}>
                    <Text style={styles.name} numberOfLines={1} ellipsizeMode="tail">{row.name}</Text>
                    {hasGreenStudentBadge(sourceUser) ? <Badge label="SV xanh" tone="success" icon={false} /> : null}
                  </View>
                  <Text style={styles.meta} numberOfLines={1} ellipsizeMode="tail">{row.displayMeta}</Text>
                </View>
                <Text style={styles.point}>{row.points.toLocaleString('vi-VN')}</Text>
              </View>
            );
          })}
        </ListGroup>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  ownCard: { gap: 8 },
  ownRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 12 },
  ownText: { flex: 1, minWidth: 0, gap: 4 },
  ownLabel: { ...typeScale.caption, color: colors.ink2 },
  ownRankText: { ...typeScale.title, color: colors.brand },
  ownTotal: { ...typeScale.body, color: colors.ink2 },
  ownPoints: { ...typeScale.bodyStrong, fontWeight: '700', color: colors.actionText, fontVariant: ['tabular-nums'], paddingBottom: 3 },
  pointsHint: { ...typeScale.caption, color: colors.ink2 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14 },
  currentUserRow: { backgroundColor: colors.panel, borderWidth: 2, borderColor: colors.accent, borderRadius: radius.md - 2 },
  rowBody: { flex: 1, minWidth: 0 },
  rank: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  top: { backgroundColor: colors.gold },
  second: { backgroundColor: '#C0C0C0' },
  third: { backgroundColor: '#CD7F32' },
  rankText: { ...typeScale.label, color: colors.ink2, fontVariant: ['tabular-nums'] },
  medalText: { color: colors.ink },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, rowGap: 2, minWidth: 0 },
  name: { ...typeScale.label, color: colors.ink, flexShrink: 1 },
  meta: { ...typeScale.caption, color: colors.ink2 },
  point: { ...typeScale.label, fontWeight: '700', color: colors.actionText, textAlign: 'right', flexShrink: 0, fontVariant: ['tabular-nums'] },
});
