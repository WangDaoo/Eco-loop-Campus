import React, { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import * as Notifications from 'expo-notifications';
import QRCode from 'react-native-qrcode-svg';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useIsFocused } from '@react-navigation/native';
import { AppButton } from '../components/AppButton';
import { Badge } from '../components/Badge';
import { SectionHeader } from '../components/Card';
import { EmptyState, Notice } from '../components/Notice';
import { ListGroup, ListRow } from '../components/List';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { Sheet } from '../components/Sheet';
import { Text } from '../components/AppText';
import { TextField } from '../components/TextField';
import { useToast } from '../components/Toast';
import { useAppContext } from '../context/AppContext';
import { buildSubmissionQrPayload } from '../services/qrPayload';
import { submissionShortCode } from '../services/scannerFlow';
import { formatDate, formatDateTime } from '../services/dateLabels';
import { getWasteTypeDisplayName, getWasteUnitDisplayLabel } from '../services/submissionPresentation';
import { enablePushNotifications } from '../services/pushNotifications';
import { colors, radius, raised } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { CreateSubmissionInput, RootStackParamList } from '../types';

type Props = NativeStackScreenProps<RootStackParamList, 'DailyTools'>;

// --- Kiểu dữ liệu cục bộ ---
type NotificationRow = {
  id: number;
  title: string;
  body: string;
  createdAt: string;
  readAt: string | null;
  /** resource_type từ DB, ví dụ 'recycling_submissions', 'feedback', 'submission_appeals', … */
  resourceType?: string;
  resourceId?: string;
};
type AppealRow = {
  id: string;
  status: string;
  message: string;
  adminResponse?: string;
  pointAdjustment?: number;
  submissionId?: string;
};
type FeedbackMessageRow = {
  id: string;
  feedbackId: string;
  authorRole: 'admin' | 'student';
  message: string;
  createdAt: string;
};
type FeedbackRow = {
  id: string;
  userId: string;
  message: string;
  status: string;
  adminNote?: string;
};
type InboxData = {
  notifications: NotificationRow[];
  appeals: AppealRow[];
  feedbackMessages: FeedbackMessageRow[];
  unreadCount: number;
};

type Segment = 'notifications' | 'exchange' | 'drafts';

const APPEAL_STATUS_LABEL: Record<string, string> = {
  open: 'Chờ xử lý',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
};
const FEEDBACK_STATUS_LABEL: Record<string, string> = {
  new: 'Chưa xử lý',
  in_progress: 'Đang xử lý',
  resolved: 'Đã giải quyết',
  rejected: 'Đã từ chối',
};
const DRAFT_STATUS_LABEL: Record<string, string> = {
  queued: 'Chờ gửi',
  blocked: 'Cần kiểm tra',
  sent: 'Đã gửi',
};
const DRAFT_TONE: Record<string, 'muted' | 'warning' | 'success' | 'danger'> = {
  queued: 'muted',
  blocked: 'warning',
  sent: 'success',
};

function mergeInbox(current: InboxData, incoming: InboxData): InboxData {
  const freshIds = new Set(incoming.notifications.map((n) => n.id));
  return {
    ...incoming,
    notifications: [
      ...incoming.notifications,
      ...current.notifications.filter((n) => !freshIds.has(n.id)),
    ].sort((a, b) => b.id - a.id),
  };
}

// --- Thành phần luồng trao đổi ---
function ThreadSheet({
  feedback,
  messages,
  visible,
  onClose,
  onSend,
}: {
  feedback: FeedbackRow;
  messages: FeedbackMessageRow[];
  visible: boolean;
  onClose: () => void;
  onSend: (id: string, text: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();
  const statusLabel =
    FEEDBACK_STATUS_LABEL[feedback.status] || feedback.status;
  const hasAdminReply = messages.some((m) => m.authorRole === 'admin');
  const lastAdminUnreplied =
    hasAdminReply &&
    messages.length > 0 &&
    messages[messages.length - 1].authorRole === 'admin';

  const handleSend = async () => {
    if (busyRef.current || !text.trim()) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await onSend(feedback.id, text.trim());
      setText('');
      showToast('Đã gửi phản hồi');
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Trao đổi"
      subtitle={statusLabel}
      footer={
        <AppButton
          title="Gửi"
          disabled={busy || !text.trim()}
          loading={busy}
          onPress={() => void handleSend()}
        />
      }
    >
      <View style={[styles.bubble, styles.bubbleUserSide]}>
        <Text style={[typeScale.tiny, { color: colors.ink3 }]}>Bạn đã gửi</Text>
        <Text style={typeScale.body}>{feedback.message}</Text>
      </View>
      {/* M12: hiện adminNote trừ khi đã có tin nhắn admin với nội dung giống hệt */}
      {feedback.adminNote &&
      !messages.some(
        (m) => m.authorRole === 'admin' && m.message === feedback.adminNote,
      ) ? (
        <View style={[styles.bubble, styles.bubbleAdminSide]}>
          <Text style={styles.bubbleAdmin}>Quản trị viên</Text>
          <Text style={typeScale.body}>{feedback.adminNote}</Text>
        </View>
      ) : null}
      {messages.map((m) => {
        const isAdmin = m.authorRole === 'admin';
        return (
          <View
            key={m.id}
            style={[
              styles.bubble,
              isAdmin ? styles.bubbleAdminSide : styles.bubbleUserSide,
            ]}
          >
            <Text style={[typeScale.tiny, { color: colors.ink3 }]}>
              {isAdmin ? 'Quản trị viên' : 'Bạn'} ·{' '}
              {formatDateTime(m.createdAt)}
            </Text>
            <Text style={typeScale.body}>{m.message}</Text>
          </View>
        );
      })}
      {lastAdminUnreplied && (
        <Notice
          tone="info"
          title="Quản trị viên vừa phản hồi"
          message="Hãy trả lời bên dưới nếu còn vướng mắc."
        />
      )}
      {error ? <Notice tone="danger" title={error} /> : null}
      <TextField
        label="Trả lời"
        multiline
        maxLength={2000}
        value={text}
        onChangeText={setText}
        editable={!busy}
        accessibilityLabel="Nội dung trao đổi phản hồi"
      />
    </Sheet>
  );
}

// --- Biểu mẫu khiếu nại ---
function AppealSheet({
  submission,
  visible,
  onClose,
  onSend,
}: {
  submission: { id: string; wasteType: string; quantity: number; unit: string; station: string; date: string } | null;
  visible: boolean;
  onClose: () => void;
  onSend: (submissionId: string, message: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState('');
  const { showToast } = useToast();

  useEffect(() => {
    if (!visible) setText('');
  }, [visible]);

  const handleSend = async () => {
    if (busyRef.current || !submission || !text.trim()) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await onSend(submission.id, text.trim());
      showToast('Đã gửi khiếu nại');
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  if (!submission) return null;
  const subtitle = `${submission.wasteType} · ${submission.quantity.toLocaleString('vi-VN')} ${submission.unit} · ${submission.station} · ${submission.date}`;

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Gửi khiếu nại"
      subtitle={subtitle}
      footer={
        <AppButton
          title="Gửi khiếu nại"
          disabled={busy || !text.trim()}
          loading={busy}
          onPress={() => void handleSend()}
        />
      }
    >
      <Text style={typeScale.body}>
        Nêu nội dung cần kiểm tra. Kết quả sẽ xuất hiện trong mục Trao đổi.
      </Text>
      {error ? <Notice tone="danger" title={error} /> : null}
      <TextField
        label="Nội dung khiếu nại"
        multiline
        maxLength={2000}
        value={text}
        onChangeText={setText}
        editable={!busy}
        accessibilityLabel="Nội dung khiếu nại"
      />
    </Sheet>
  );
}

export default function DailyToolsScreen({ route, navigation }: Props) {
  const {
    currentUser,
    dailyRequest,
    outbox,
    syncDrafts,
    removeDraft,
    retryDraft,
    submissions,
    feedbacks,
    stations,
    wasteTypes,
  } = useAppContext();
  const { showToast } = useToast();
  const isFocused = useIsFocused();
  // Ref để tránh stale closure trong setInterval (effect không re-run khi focus thay đổi)
  const isFocusedRef = useRef(isFocused);
  useEffect(() => { isFocusedRef.current = isFocused; }, [isFocused]);
  const isMountedRef = useRef(true);
  const userIdRef = useRef(currentUser.id);

  const [data, setData] = useState<InboxData>({
    notifications: [],
    appeals: [],
    feedbackMessages: [],
    unreadCount: 0,
  });
  const [segment, setSegment] = useState<Segment>(route?.params?.segment ?? 'notifications');
  const [actionError, setActionError] = useState('');
  const [pollError, setPollError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [hasOlder, setHasOlder] = useState(true);
  const [pushAllowed, setPushAllowed] = useState<boolean | null>(null);
  const [openThreadId, setOpenThreadId] = useState<string | null>(null);
  const [appealSheetVisible, setAppealSheetVisible] = useState(false);

  // Mở form khiếu nại trực tiếp khi vào từ route.params.submissionId
  const submissionId = route?.params?.submissionId;
  const selectedSubmission = submissionId
    ? submissions.find(
        (s) => s.id === submissionId && s.userId === currentUser.id,
      )
    : undefined;

  // Chuẩn bị thông tin mô tả lượt gửi cho form khiếu nại
  const appealTarget = selectedSubmission
    ? {
        id: selectedSubmission.id,
        wasteType: getWasteTypeDisplayName(wasteTypes, selectedSubmission.wasteTypeId),
        quantity: selectedSubmission.quantity,
        unit: getWasteUnitDisplayLabel(selectedSubmission.unit),
        station: stations.find((s) => s.id === selectedSubmission.binId)?.name ?? selectedSubmission.binId,
        date: formatDate(selectedSubmission.createdAt),
      }
    : null;

  // M19: chỉ mở sheet một lần cho mỗi submissionId; các lần refresh sau không mở lại
  const lastOpenedAppealIdRef = useRef<string | null>(null);
  useEffect(() => {
    const openKey = `${currentUser.id}:${submissionId ?? ''}`;
    if (selectedSubmission && lastOpenedAppealIdRef.current !== openKey) {
      lastOpenedAppealIdRef.current = openKey;
      setSegment('exchange');
      setAppealSheetVisible(true);
    }
  }, [currentUser.id, selectedSubmission, submissionId]);

  // Kiểm tra quyền push một lần khi mount
  useEffect(() => {
    Notifications.getPermissionsAsync()
      .then((r) => {
        if (isMountedRef.current && userIdRef.current === currentUser.id) {
          setPushAllowed(r.status === 'granted');
        }
      })
      .catch(() => undefined);
  }, [currentUser.id]);

  // Tải dữ liệu và bật poll khi màn hình hiển thị
  useEffect(() => {
    isMountedRef.current = true;
    userIdRef.current = currentUser.id;
    // Reset khi người dùng thay đổi
    setData({ notifications: [], appeals: [], feedbackMessages: [], unreadCount: 0 });
    setActionError('');
    setPollError('');

    const refresh = () =>
      dailyRequest()
        .then((r) => {
          if (isMountedRef.current && userIdRef.current === currentUser.id) {
            setData((current) => mergeInbox(current, r.data as InboxData));
            // M11: kết nối thành công → xóa lỗi poll cũ
            setPollError('');
          }
        })
        .catch((e) => {
          if (isMountedRef.current && userIdRef.current === currentUser.id) {
            setPollError((e as Error).message);
          }
        });

    void refresh();

    const timer = setInterval(() => {
      if (!isFocusedRef.current) return;
      setNow(Date.now());
      void refresh();
    }, 10000);

    return () => {
      isMountedRef.current = false;
      clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUser.id, dailyRequest]);

  // Tải lại sau một hành động, không để lỗi poll ghi đè lên kết quả hành động
  const reloadAfterAction = async () => {
    try {
      const r = await dailyRequest();
      if (isMountedRef.current && userIdRef.current === currentUser.id) {
        setData((current) => mergeInbox(current, r.data as InboxData));
      }
    } catch {
      // im lặng; lỗi poll không ghi đè thông báo về hành động vừa thực hiện
    }
  };

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError('');
    try {
      await action();
      await reloadAfterAction();
    } catch (e) {
      if (isMountedRef.current) setActionError((e as Error).message);
    } finally {
      if (isMountedRef.current) setBusy(false);
    }
  };

  // --- M13: điều hướng từ thông báo ---
  /**
   * Trả về hàm điều hướng nếu thông báo có màn hình đích; undefined nếu không.
   * resource_type khớp với tên bảng trong DB (snake_case).
   */
  const getNotificationNavigate = (n: NotificationRow): (() => void) | undefined => {
    const rt = n.resourceType;
    if (!rt) return undefined;
    if (rt === 'recycling_submissions' || rt === 'point_history') {
      return () => navigation.navigate('History');
    }
    if (rt === 'reward_redemption_batches') {
      return () => navigation.navigate('Rewards');
    }
    if (rt === 'moments') return () => navigation.navigate('Moments');
    if (rt === 'feedback') {
      // Điều hướng sang tab trao đổi; mở thread nếu tìm thấy feedback
      return () => {
        setSegment('exchange');
        if (n.resourceId) {
          const fb = feedbacks.find((f) => f.id === n.resourceId);
          if (fb) setOpenThreadId(n.resourceId);
        }
      };
    }
    if (rt === 'submission_appeals') {
      return () => setSegment('exchange');
    }
    if (rt === 'duty_shifts' || rt === 'collection_tasks') {
      // Ca trực và việc thu gom nằm ở tab Ca trực, tab này chỉ có trong ứng dụng của tình nguyện viên.
      if (currentUser.role !== 'volunteer') return undefined;
      return () => navigation.navigate('MainTabs', { screen: 'Duty' });
    }
    return undefined;
  };

  // --- Phần Thông báo ---
  const unreadNotifications = data.notifications.filter((n) => !n.readAt);
  const unreadCount = data.unreadCount || unreadNotifications.length;

  const markRead = (n: NotificationRow) =>
    run(async () => {
      const result = await dailyRequest(`/notifications/${n.id}/read`, {});
      if (isMountedRef.current) {
        setData((d) => ({
          ...d,
          notifications: d.notifications.map((item) =>
            item.id === n.id ? (result.data as NotificationRow) : item,
          ),
        }));
      }
    });

  // "Đọc tất cả": không có endpoint, dùng vòng lặp khi số lượng nhỏ (≤10)
  const markAllRead = () =>
    run(async () => {
      const unread = data.notifications.filter((n) => !n.readAt);
      if (unread.length > 10) {
        // Quá nhiều để gửi từng request; bỏ qua tính năng này khi không có endpoint
        return;
      }
      for (const n of unread) {
        await dailyRequest(`/notifications/${n.id}/read`, {});
      }
    });

  const loadOlder = () =>
    run(async () => {
      const last = data.notifications[data.notifications.length - 1];
      if (!last) return;
      const older = (await dailyRequest(`?before=${last.id}`))
        .data as InboxData;
      if (isMountedRef.current) {
        setData((d) => mergeInbox(d, older));
        if (older.notifications.length < 100) setHasOlder(false);
      }
    });

  // --- Phần Trao đổi ---
  const myFeedbacks = feedbacks.filter((f) => f.userId === currentUser.id);
  const myAppeals = data.appeals;

  const openThread = openThreadId
    ? myFeedbacks.find((f) => f.id === openThreadId)
    : null;

  // --- Phần Bản nháp ---
  const waitingDrafts = outbox.filter((item) => item.state === 'queued');

  const getStationName = (binId: string) =>
    stations.find((s) => s.id === binId)?.name ?? binId;

  // --- Render theo phân đoạn ---
  const segmentOptions = [
    { id: 'notifications' as const, label: 'Thông báo', count: unreadCount || undefined },
    { id: 'exchange' as const, label: 'Trao đổi' },
    { id: 'drafts' as const, label: 'Bản nháp', count: outbox.length || undefined },
  ];

  const notificationsSegment = (
    <>
      {pushAllowed === false && (
        <Notice
          tone="info"
          title="Chưa bật thông báo đẩy"
          message="Cho phép để nhận thông báo ngay khi có cập nhật mới."
          actionLabel="Bật thông báo"
          onAction={() =>
            void run(async () => {
              await enablePushNotifications(dailyRequest);
              setPushAllowed(true);
              showToast('Đã bật thông báo đẩy');
            })
          }
        />
      )}
      {!data.notifications.length ? (
        <EmptyState
          icon="notifications-outline"
          title="Chưa có thông báo"
          message="Các cập nhật về lượt gửi và điểm sẽ xuất hiện ở đây."
        />
      ) : (
        <ListGroup>
          {data.notifications.map((n) => {
            const navigate = getNotificationNavigate(n);
            const hasTarget = Boolean(navigate);
            return (
              <ListRow
                key={n.id}
                title={n.title}
                subtitle={n.body}
                meta={formatDateTime(n.createdAt)}
                leading={
                  /* M13: giữ chỗ dot để text không dịch chuyển khi row đã đọc */
                  !n.readAt
                    ? <View style={styles.unreadDot} />
                    : <View style={styles.unreadDotPlaceholder} />
                }
                // M13: chỉ hiện ">" khi có màn hình đích
                chevron={hasTarget}
                onPress={
                  navigate
                    ? () => { if (!n.readAt) void markRead(n); navigate(); }
                    : !n.readAt
                    ? () => void markRead(n)
                    : undefined
                }
              />
            );
          })}
        </ListGroup>
      )}
      {unreadNotifications.length > 0 && unreadNotifications.length <= 10 && (
        <AppButton
          title="Đọc tất cả"
          variant="light"
          size="sm"
          disabled={busy}
          onPress={() => void markAllRead()}
        />
      )}
      {hasOlder && data.notifications.length >= 100 && (
        <AppButton
          title="Xem thông báo cũ hơn"
          variant="ghost"
          disabled={busy}
          onPress={() => void loadOlder()}
        />
      )}
    </>
  );

  const exchangeSegment = (
    <>
      {!myFeedbacks.length && !myAppeals.length ? (
        <EmptyState
          icon="chatbubble-outline"
          title="Chưa có trao đổi"
          message="Khiếu nại một lượt gửi từ màn hình Lịch sử hoặc gửi phản hồi từ màn hình Gửi rác."
        />
      ) : null}
      {myAppeals.length > 0 && (
        <>
          <SectionHeader title="Khiếu nại" />
          <ListGroup>
            {myAppeals.map((a) => {
              // M20: hiện thông tin lượt gửi liên quan khi có submissionId
              const relatedSubmission = a.submissionId
                ? submissions.find((s) => s.id === a.submissionId)
                : undefined;
              const appealMeta = relatedSubmission
                ? [
                    getWasteTypeDisplayName(wasteTypes, relatedSubmission.wasteTypeId),
                    formatDate(relatedSubmission.createdAt),
                  ].join(' · ')
                : undefined;
              return (
                <ListRow
                  key={a.id}
                  title={a.message}
                  subtitle={
                    a.adminResponse
                      ? `Phản hồi: ${a.adminResponse}${a.pointAdjustment ? ` · Điều chỉnh ${a.pointAdjustment} điểm` : ''}`
                      : appealMeta
                  }
                  meta={appealMeta && a.adminResponse ? appealMeta : undefined}
                  trailing={
                    <Badge
                      label={APPEAL_STATUS_LABEL[a.status] ?? a.status}
                      tone={
                        a.status === 'accepted'
                          ? 'success'
                          : a.status === 'rejected'
                          ? 'danger'
                          : 'warning'
                      }
                    />
                  }
                />
              );
            })}
          </ListGroup>
        </>
      )}
      {myFeedbacks.length > 0 && (
        <>
          <SectionHeader title="Phản hồi" />
          <ListGroup>
            {myFeedbacks.map((f) => {
              const threadMessages = data.feedbackMessages.filter(
                (m) => m.feedbackId === f.id,
              );
              const lastMsg = threadMessages[threadMessages.length - 1];
              const hasAdminWaiting =
                lastMsg?.authorRole === 'admin';
              return (
                <ListRow
                  key={f.id}
                  title={f.message}
                  subtitle={lastMsg?.message}
                  meta={lastMsg ? formatDateTime(lastMsg.createdAt) : undefined}
                  trailing={
                    <View style={styles.trailingStack}>
                      <Badge
                        label={FEEDBACK_STATUS_LABEL[f.status] ?? f.status}
                        tone={
                          f.status === 'resolved'
                            ? 'success'
                            : f.status === 'rejected'
                            ? 'danger'
                            : 'info'
                        }
                      />
                      {hasAdminWaiting && (
                        <Badge label="Cần trả lời" tone="warning" icon={false} />
                      )}
                    </View>
                  }
                  onPress={() => setOpenThreadId(f.id)}
                />
              );
            })}
          </ListGroup>
        </>
      )}
      {openThread && (
        <ThreadSheet
          feedback={openThread as FeedbackRow}
          messages={data.feedbackMessages.filter(
            (m) => m.feedbackId === openThread.id,
          )}
          visible={openThreadId !== null}
          onClose={() => setOpenThreadId(null)}
          onSend={async (id, text) => {
            await dailyRequest(`/feedback/${id}/messages`, { message: text });
            await reloadAfterAction();
          }}
        />
      )}
      <AppealSheet
        submission={appealTarget}
        visible={appealSheetVisible}
        onClose={() => setAppealSheetVisible(false)}
        onSend={async (sid, message) => {
          await dailyRequest('/appeals', { submissionId: sid, message });
          await reloadAfterAction();
        }}
      />
    </>
  );

  const draftsSegment = (
    <>
      {!outbox.length ? (
        <EmptyState
          icon="document-outline"
          title="Chưa có bản nháp"
          message='Bản nháp được tạo trên màn hình "Gửi rác" khi lượt gửi chờ kết nối.'
        />
      ) : (
        <>
          {waitingDrafts.length > 0 && (
            <AppButton
              title="Gửi tất cả"
              disabled={busy}
              loading={busy}
              onPress={() => void run(syncDrafts)}
            />
          )}
          <ListGroup>
            {outbox.map((item) => {
              const input = item.payload as CreateSubmissionInput;
              const live = submissions.find((s) => s.id === item.resultId);
              const status = live?.status ?? item.result?.status;
              const expires = live?.expiredAt ?? item.result?.expiredAt;
              const token = live?.qrToken ?? item.result?.qrToken;
              const showQr =
                item.kind === 'submission' &&
                item.state === 'sent' &&
                token &&
                expires &&
                new Date(expires).getTime() > now &&
                status === 'CREATED';

              const wasteLabel = getWasteTypeDisplayName(wasteTypes, input.wasteTypeId ?? '');
              const wasteType = wasteTypes.find((wt) => wt.id === input.wasteTypeId);
              const unitLabel = getWasteUnitDisplayLabel(wasteType?.unit ?? 'item');
              const stationName = getStationName(input.binId ?? '');
              const rowTitle =
                item.kind === 'submission'
                  ? `${wasteLabel} · ${(input.quantity ?? 0).toLocaleString('vi-VN')} ${unitLabel} · ${stationName}`
                  : (item.payload as { message?: string }).message ?? 'Phản hồi';

              return (
                <View key={item.id} style={styles.draftRow}>
                  <ListRow
                    title={rowTitle}
                    subtitle={
                      item.error
                        ? item.error
                        : item.state === 'sent' && !showQr && item.kind === 'submission'
                        ? 'Kiểm tra kết quả trong lịch sử.'
                        : undefined
                    }
                    meta={formatDateTime(item.createdAt)}
                    trailing={
                      <Badge
                        label={DRAFT_STATUS_LABEL[item.state] ?? item.state}
                        tone={DRAFT_TONE[item.state] ?? 'muted'}
                      />
                    }
                  />
                  {showQr && (
                    <View style={styles.qrBlock}>
                      <QRCode
                        size={190}
                        value={buildSubmissionQrPayload({
                          id: item.resultId!,
                          binId: input.binId,
                          qrToken: token!,
                          expiredAt: expires,
                        })}
                      />
                      <Text style={[typeScale.caption, { color: colors.ink3 }]}>
                        Mã đối chiếu {submissionShortCode(token!)} · hết hạn {formatDateTime(expires!)}
                      </Text>
                    </View>
                  )}
                  <View style={styles.draftActions}>
                    {item.state === 'blocked' && (
                      <AppButton
                        title="Gửi lại"
                        variant="light"
                        size="sm"
                        disabled={busy}
                        onPress={() => void run(() => retryDraft(item.id))}
                      />
                    )}
                    <AppButton
                      title={item.state === 'sent' ? 'Ẩn' : 'Xóa'}
                      variant="danger"
                      size="sm"
                      disabled={busy}
                      onPress={() =>
                        Alert.alert(
                          item.state === 'sent'
                            ? 'Ẩn khỏi danh sách'
                            : 'Xóa bản nháp',
                          item.state === 'sent'
                            ? 'Lượt đã gửi trên máy chủ vẫn được giữ trong lịch sử.'
                            : 'Bản nháp chưa gửi sẽ bị xóa vĩnh viễn.',
                          [
                            { text: 'Giữ lại', style: 'cancel' },
                            {
                              text: item.state === 'sent' ? 'Ẩn' : 'Xóa',
                              style: 'destructive',
                              onPress: () => void run(() => removeDraft(item.id)),
                            },
                          ],
                        )
                      }
                    />
                  </View>
                </View>
              );
            })}
          </ListGroup>
        </>
      )}
    </>
  );

  return (
    <Screen title="Hộp thư" scroll onRefresh={reloadAfterAction}>
      {actionError ? (
        <Notice
          tone="danger"
          title={actionError}
          actionLabel="Thử lại"
          onAction={() => setActionError('')}
        />
      ) : pollError ? (
        <Notice
          tone="warning"
          title="Chưa tải được dữ liệu mới"
          message={pollError}
          actionLabel="Thử lại"
          onAction={() => {
            setPollError('');
            void run(async () => { /* kích hoạt reload */ });
          }}
        />
      ) : null}
      <SegmentedControl
        options={segmentOptions}
        value={segment}
        onChange={setSegment}
        label="Phần hộp thư"
      />
      {segment === 'notifications' && notificationsSegment}
      {segment === 'exchange' && exchangeSegment}
      {segment === 'drafts' && draftsSegment}
    </Screen>
  );
}

const styles = StyleSheet.create({
  unreadDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.actionText,
    marginLeft: 4,
  },
  // M13: giữ chỗ cho dot để text không dịch chuyển khi row đã đọc
  unreadDotPlaceholder: {
    width: 10,
    height: 10,
    marginLeft: 4,
  },
  trailingStack: {
    alignItems: 'flex-end',
    gap: 4,
  },
  bubble: {
    gap: 4,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceSunken,
  },
  bubbleAdminSide: {
    backgroundColor: colors.infoSoft,
    borderWidth: 1,
    borderColor: colors.infoLine,
    alignSelf: 'flex-start',
    maxWidth: '90%',
  },
  bubbleUserSide: {
    alignSelf: 'flex-end',
    maxWidth: '90%',
  },
  bubbleAdmin: {
    ...typeScale.tiny,
    color: colors.info,
    fontWeight: '600',
  },
  draftRow: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    ...raised,
    overflow: 'hidden',
    gap: 0,
  },
  draftActions: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  qrBlock: {
    alignItems: 'center',
    padding: 16,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
