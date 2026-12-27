import React, { useEffect, useRef, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppButton } from '../components/AppButton';
import { Badge } from '../components/Badge';
import { Card, SectionHeader } from '../components/Card';
import { EmptyState, LoadingState, Notice } from '../components/Notice';
import { ListGroup, ListRow } from '../components/List';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/AppText';
import { TextField } from '../components/TextField';
import { useToast } from '../components/Toast';
import { useAppContext } from '../context/AppContext';
import { formatDate, formatDateTime } from '../services/dateLabels';
import { getWasteUnitDisplayLabel } from '../services/submissionPresentation';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'Engagement'>;

// --- Kiểu dữ liệu cục bộ ---
type ProgressEntry = { unit: string; quantity: number; submissions: number };
type CampaignRow = {
  id: string;
  title: string;
  description?: string;
  startsAt: string;
  endsAt: string;
  status: string;
  participantCount: number;
  activeParticipantCount: number;
  progress: ProgressEntry[];
  joined: boolean;
};
type GroupRow = {
  id: string;
  name: string;
  description?: string;
  memberCount: number;
  joined: boolean;
};
type MessageRow = {
  id: string;
  userId: string;
  groupId: string;
  authorName: string;
  message: string;
  status: 'pending' | 'published' | 'hidden';
  parentId: string | null;
  createdAt: string;
  moderationNote?: string;
};
type ReceiptRow = { sourceUrl?: string };
type ImpactData = {
  methodology?: string;
  confirmedByUnit: Array<{ unit: string; quantity: number; submissions: number }>;
  receivedWeightKg: number;
  estimatedCo2Kg: number | null;
  unestimatedWeightKg: number;
  receipts: ReceiptRow[];
};
type EngagementData = {
  campaigns: CampaignRow[];
  groups: GroupRow[];
  messages: MessageRow[];
  impact: ImpactData;
};

type Segment = 'campaigns' | 'community' | 'impact';

const ERROR_MESSAGES: Record<string, string> = {
  CAMPAIGN_CLOSED: 'Chiến dịch đã đóng hoặc hết thời gian.',
  JOIN_COMMUNITY_FIRST: 'Hãy tham gia nhóm trước khi đăng bài.',
  INVALID_COMMUNITY_PARENT: 'Bài gốc chưa được duyệt hoặc đã ẩn.',
};

function describeParticipants(active: number, total: number) {
  if (total === 0) return 'Chưa có ai tham gia';
  const current = `${active.toLocaleString('vi-VN')} người đang tham gia`;
  return total > active ? `${current} · ${total.toLocaleString('vi-VN')} người từng tham gia` : current;
}

function remainingDays(endsAt: string) {
  const diff = new Date(endsAt).getTime() - Date.now();
  const days = Math.ceil(diff / 86400000);
  return days > 0 ? `Còn ${days} ngày` : 'Đã kết thúc';
}

// --- Màn hình soạn bài ---
function ComposeSheet({
  visible,
  group,
  parent,
  onClose,
  onSend,
}: {
  visible: boolean;
  group: GroupRow | null;
  parent: MessageRow | null;
  onClose: () => void;
  onSend: (groupId: string, content: string, parentId: string) => Promise<void>;
}) {
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  // State chỉ khóa nút sau lần vẽ lại, nên hai lần chạm liền nhau cần thêm khóa tức thời này.
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  useEffect(() => {
    if (!visible) { setContent(''); setError(''); }
  }, [visible]);

  const handleSend = async () => {
    if (busyRef.current || !group || !content.trim()) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await onSend(group.id, content.trim(), parent?.id ?? '');
      showToast('Đã gửi, chờ duyệt');
      onClose();
    } catch (e) {
      const key = (e as Error).message;
      setError(ERROR_MESSAGES[key] ?? key);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title={parent ? 'Trả lời bài viết' : 'Bài viết mới'}
      subtitle={group?.name}
      footer={
        <AppButton
          title="Gửi để duyệt"
          disabled={busy || !content.trim()}
          loading={busy}
          onPress={() => void handleSend()}
        />
      }
    >
      {parent && (
        <View style={styles.quoteBlock}>
          <Text style={[typeScale.caption, { color: colors.ink3 }]}>
            {parent.authorName}
          </Text>
          <Text style={typeScale.body} numberOfLines={3}>
            {parent.message}
          </Text>
        </View>
      )}
      {error ? <Notice tone="danger" title={error} /> : null}
      <Text style={[typeScale.caption, { color: colors.ink3 }]}>
        Nội dung xuất hiện sau khi được duyệt bởi quản trị viên.
      </Text>
      <TextField
        label="Nội dung"
        multiline
        maxLength={2000}
        value={content}
        onChangeText={setContent}
        editable={!busy}
        accessibilityLabel="Nội dung cộng đồng"
      />
    </Sheet>
  );
}

export default function EngagementScreen(_: Props) {
  const { engagementRequest, currentUser } = useAppContext();
  const { showToast } = useToast();
  const isMountedRef = useRef(true);
  const userIdRef = useRef(currentUser.id);

  const [data, setData] = useState<EngagementData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [segment, setSegment] = useState<Segment>('campaigns');

  // Soạn bài
  const [composeGroup, setComposeGroup] = useState<GroupRow | null>(null);
  const [composeParent, setComposeParent] = useState<MessageRow | null>(null);
  const [composeVisible, setComposeVisible] = useState(false);

  const load = async () => {
    if (!isMountedRef.current) return;
    setLoading(true);
    setLoadError('');
    try {
      const r = await engagementRequest();
      if (isMountedRef.current && userIdRef.current === currentUser.id) {
        setData(r.data as EngagementData);
      }
    } catch (e) {
      if (isMountedRef.current && userIdRef.current === currentUser.id) {
        setLoadError((e as Error).message);
      }
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  };

  useEffect(() => {
    isMountedRef.current = true;
    userIdRef.current = currentUser.id;
    setData(null);
    setLoading(true);
    setLoadError('');
    void load();
    return () => {
      isMountedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id, engagementRequest]);

  // Thực hiện một thao tác rồi tải lại, không xóa trắng trang
  const run = async (path?: string, body?: Record<string, unknown>) => {
    setBusy(true);
    setActionError('');
    try {
      if (path) await engagementRequest(path, body ?? {});
      const r = await engagementRequest();
      if (isMountedRef.current && userIdRef.current === currentUser.id) {
        setData(r.data as EngagementData);
      }
      return true;
    } catch (e) {
      const key = (e as Error).message;
      if (isMountedRef.current) {
        setActionError(ERROR_MESSAGES[key] ?? key);
      }
      return false;
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  const confirmLeave = (label: string, action: () => void) =>
    Alert.alert(
      `Rời ${label}?`,
      `Bạn có thể tham gia lại bất cứ lúc nào.`,
      [
        { text: 'Giữ lại', style: 'cancel' },
        { text: 'Rời', style: 'destructive', onPress: action },
      ],
    );

  // --- Phần Chiến dịch ---
  const renderCampaigns = () => {
    if (!data) return null;
    if (!data.campaigns.length)
      return (
        <EmptyState
          icon="flag-outline"
          title="Chưa có chiến dịch"
          message="Các lượt đóng góp vẫn được ghi nhận bình thường."
        />
      );

    // Sắp xếp: đang tham gia và còn hoạt động lên đầu, đã kết thúc xuống cuối
    const sorted = [...data.campaigns].sort((a, b) => {
      const aActive = a.status === 'active' && new Date(a.endsAt).getTime() > Date.now();
      const bActive = b.status === 'active' && new Date(b.endsAt).getTime() > Date.now();
      const aJoined = a.joined;
      const bJoined = b.joined;
      if (aJoined && aActive && !(bJoined && bActive)) return -1;
      if (bJoined && bActive && !(aJoined && aActive)) return 1;
      if (aActive && !bActive) return -1;
      if (bActive && !aActive) return 1;
      return 0;
    });

    // Câu nhắc tham gia trước khi đóng góp — hiển thị một lần duy nhất
    const hasActiveCampaigns = sorted.some(
      (c) => c.status === 'active' && new Date(c.endsAt).getTime() > Date.now() && !c.joined,
    );

    return (
      <>
        {hasActiveCampaigns && (
          <Notice
            tone="info"
            title="Hãy tham gia chiến dịch trước khi đóng góp để lượt gửi được tính."
          />
        )}
        {sorted.map((c) => {
          const isActive = c.status === 'active' && new Date(c.endsAt).getTime() > Date.now();
          return (
            <Card key={c.id}>
              <View style={styles.campaignHeader}>
                <Text style={typeScale.heading}>{c.title}</Text>
                {c.joined && (
                  <Badge label="Đã tham gia" tone="success" icon={false} />
                )}
              </View>
              <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                {formatDate(c.startsAt)} – {formatDate(c.endsAt)} · {remainingDays(c.endsAt)}
              </Text>
              <Text style={typeScale.body}>
                {describeParticipants(c.activeParticipantCount, c.participantCount)}
              </Text>
              {c.progress.map(({ unit, quantity, submissions }) => (
                <Text key={unit} style={typeScale.body}>
                  {quantity.toLocaleString('vi-VN')}{' '}
                  {getWasteUnitDisplayLabel(unit as 'item' | 'kg' | 'g')} được xác nhận ·{' '}
                  {submissions.toLocaleString('vi-VN')} lượt
                </Text>
              ))}
              <AppButton
                title={c.joined ? 'Rời chiến dịch' : 'Tham gia chiến dịch'}
                disabled={busy || (!c.joined && !isActive)}
                variant={c.joined ? 'light' : 'primary'}
                onPress={() => {
                  if (c.joined) {
                    confirmLeave('chiến dịch', () =>
                      void run(`/campaigns/${c.id}/leave`),
                    );
                  } else {
                    void run(`/campaigns/${c.id}/join`);
                  }
                }}
              />
            </Card>
          );
        })}
      </>
    );
  };

  // --- Phần Cộng đồng ---
  const renderCommunity = () => {
    if (!data) return null;
    const topPosts = data.messages.filter((m) => !m.parentId);
    const firstJoinedGroup = data.groups.find((g) => g.joined);
    return (
      <>
        {firstJoinedGroup ? (
          <AppButton
            title="Viết bài mới"
            variant="light"
            icon="create-outline"
            disabled={busy}
            onPress={() => {
              setComposeGroup(firstJoinedGroup);
              setComposeParent(null);
              setComposeVisible(true);
            }}
          />
        ) : data.groups.length > 0 ? (
          <Text style={[typeScale.body, { color: colors.ink2 }]}>
            Tham gia một nhóm bên dưới để viết bài và trả lời.
          </Text>
        ) : null}
        {!data.groups.length ? (
          <EmptyState
            icon="people-outline"
            title="Chưa có nhóm"
            message="Nhóm cộng đồng sẽ xuất hiện ở đây khi được tạo."
          />
        ) : (
          <>
            <SectionHeader title="Nhóm" />
            <ListGroup>
              {data.groups.map((g) => (
                <ListRow
                  key={g.id}
                  title={g.name}
                  subtitle={g.description}
                  meta={`${g.memberCount.toLocaleString('vi-VN')} thành viên`}
                  trailing={
                    <AppButton
                      title={g.joined ? 'Rời' : 'Tham gia'}
                      variant={g.joined ? 'light' : 'primary'}
                      size="sm"
                      disabled={busy}
                      onPress={() => {
                        if (g.joined) {
                          confirmLeave(`nhóm ${g.name}`, () =>
                            void run(`/groups/${g.id}/leave`),
                          );
                        } else {
                          void run(`/groups/${g.id}/join`);
                        }
                      }}
                    />
                  }
                />
              ))}
            </ListGroup>
          </>
        )}
        {topPosts.length > 0 && (
          <>
            <SectionHeader title="Bài viết" />
            {topPosts.map((m) => {
              const groupName =
                data.groups.find((g) => g.id === m.groupId)?.name ?? '';
              const isOwn = m.userId === currentUser.id;
              const replies = data.messages.filter((r) => r.parentId === m.id);
              const canReply =
                m.status === 'published' &&
                data.groups.find((g) => g.id === m.groupId)?.joined;

              return (
                <Card key={m.id}>
                  <View style={styles.postHeader}>
                    <View>
                      <Text style={typeScale.bodyStrong}>{m.authorName}</Text>
                      <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                        {groupName} · {formatDateTime(m.createdAt)}
                      </Text>
                    </View>
                    <Badge
                      label={
                        m.status === 'published'
                          ? 'Đã xuất bản'
                          : m.status === 'hidden'
                          ? 'Đã ẩn'
                          : 'Chờ duyệt'
                      }
                      tone={
                        m.status === 'published'
                          ? 'success'
                          : m.status === 'hidden'
                          ? 'danger'
                          : 'muted'
                      }
                    />
                  </View>
                  {/* Bài chờ duyệt chỉ hiện cho chính chủ */}
                  {m.status !== 'pending' || isOwn ? (
                    <Text style={typeScale.body}>{m.message}</Text>
                  ) : null}
                  {isOwn && m.moderationNote ? (
                    <Notice
                      tone="warning"
                      title="Quản trị viên đã ghi chú"
                      message={m.moderationNote}
                    />
                  ) : null}
                  {replies.map((r) => {
                    const rIsOwn = r.userId === currentUser.id;
                    if (r.status === 'pending' && !rIsOwn) return null;
                    return (
                      <View key={r.id} style={styles.reply}>
                        <Text style={typeScale.bodyStrong}>{r.authorName}</Text>
                        <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                          {r.status === 'pending' ? 'Chờ duyệt' : formatDateTime(r.createdAt)}
                        </Text>
                        <Text style={typeScale.body}>{r.message}</Text>
                      </View>
                    );
                  })}
                  {canReply && (
                    <AppButton
                      title="Trả lời"
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onPress={() => {
                        const grp = data.groups.find((g) => g.id === m.groupId) ?? null;
                        setComposeGroup(grp);
                        setComposeParent(m);
                        setComposeVisible(true);
                      }}
                    />
                  )}
                </Card>
              );
            })}
          </>
        )}
        <ComposeSheet
          visible={composeVisible}
          group={composeGroup}
          parent={composeParent}
          onClose={() => setComposeVisible(false)}
          onSend={async (groupId, content, parentId) => {
            await engagementRequest('/messages', {
              groupId,
              message: content,
              parentId: parentId || '',
            });
            // Bài đã gửi xong; nếu chỉ tải lại hỏng thì nói đúng như vậy, không báo gửi lỗi.
            if (!(await run())) setActionError('Bài viết đã gửi. Chưa tải lại được danh sách, kéo xuống để thử lại.');
          }}
        />
      </>
    );
  };

  // --- Phần Tác động ---
  const renderImpact = () => {
    if (!data) return null;
    const { impact } = data;
    const sourceUrls = Array.from(
      new Set<string>(
        impact.receipts.map((r) => r.sourceUrl).filter((u): u is string => Boolean(u)),
      ),
    );
    return (
      <>
        <Card>
          <Text style={[typeScale.label, { color: colors.ink2 }]}>
            Toàn trường đã gửi và được xác nhận
          </Text>
          {impact.confirmedByUnit.length === 0 && (
            <Text style={typeScale.body}>Chưa có lượt gửi nào được xác nhận.</Text>
          )}
          {impact.confirmedByUnit.map(({ unit, quantity }) => (
            <View key={unit} style={styles.statRow}>
              <Text style={[typeScale.display, { fontWeight: '700' }]}>
                {quantity.toLocaleString('vi-VN')}
              </Text>
              <Text style={[typeScale.heading, { color: colors.ink2 }]}>
                {' '}{getWasteUnitDisplayLabel(unit as 'item' | 'kg' | 'g')}
              </Text>
            </View>
          ))}
          <Text style={typeScale.body}>
            Đối tác thực nhận {impact.receivedWeightKg.toLocaleString('vi-VN')} kg
          </Text>
          {impact.estimatedCo2Kg === null ? (
            <Text style={[typeScale.body, { color: colors.ink3 }]}>
              Chưa có hệ số CO2 để ước tính.
            </Text>
          ) : (
            <Text style={typeScale.body}>
              CO2 ước tính · {impact.estimatedCo2Kg.toLocaleString('vi-VN')} kg CO2e
            </Text>
          )}
          {impact.estimatedCo2Kg !== null && impact.unestimatedWeightKg > 0 && (
            <Text style={[typeScale.caption, { color: colors.ink3 }]}>
              {impact.unestimatedWeightKg.toLocaleString('vi-VN')} kg vật liệu chưa có hệ số.
            </Text>
          )}
        </Card>
        {impact.methodology ? (
          <Text style={[typeScale.caption, { color: colors.ink3 }]}>
            Phương pháp: {impact.methodology}
          </Text>
        ) : null}
        {sourceUrls.map((url) => (
          <AppButton
            key={url}
            title="Xem nguồn hệ số tác động"
            variant="ghost"
            size="sm"
            onPress={() => void Linking.openURL(url)}
          />
        ))}
      </>
    );
  };

  const segmentOptions = [
    { id: 'campaigns' as const, label: 'Chiến dịch' },
    { id: 'community' as const, label: 'Cộng đồng' },
    { id: 'impact' as const, label: 'Tác động' },
  ];

  return (
    <Screen
      title="Chiến dịch và cộng đồng"
      scroll
      onRefresh={load}
    >
      {actionError ? (
        <Notice
          tone="danger"
          title={actionError}
          actionLabel="Đóng"
          onAction={() => setActionError('')}
        />
      ) : null}
      <SegmentedControl
        options={segmentOptions}
        value={segment}
        onChange={setSegment}
        label="Phần chiến dịch và cộng đồng"
      />
      {loading && !data ? (
        <LoadingState label="Đang tải chiến dịch và cộng đồng…" />
      ) : loadError ? (
        <Notice
          tone="danger"
          title="Chưa tải được dữ liệu"
          message={loadError}
          actionLabel="Thử lại"
          onAction={() => void load()}
        />
      ) : (
        <>
          {segment === 'campaigns' && renderCampaigns()}
          {segment === 'community' && renderCommunity()}
          {segment === 'impact' && renderImpact()}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  campaignHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  postHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  reply: {
    marginLeft: 12,
    paddingVertical: 8,
    paddingLeft: 12,
    borderLeftWidth: 2,
    borderLeftColor: colors.line,
    gap: 2,
  },
  quoteBlock: {
    padding: 10,
    borderLeftWidth: 3,
    borderLeftColor: colors.lineStrong,
    backgroundColor: colors.surfaceSunken,
    borderRadius: 6,
    gap: 4,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
  },
});
