import React, { useEffect, useState } from 'react';
import { Alert, StyleSheet, Text, TextInput, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { AppButton } from '../components/AppButton';
import { Card } from '../components/Card';
import { Screen } from '../components/Screen';
import { useAppContext } from '../context/AppContext';
import { CreateSubmissionInput } from '../types';
import { buildSubmissionQrPayload } from '../services/qrPayload';
import { colors } from '../theme/colors';
import { enablePushNotifications } from '../services/pushNotifications';

type Row = Record<string, any>;
const statusLabel: Record<string, string> = {
  open: 'Chờ xử lý',
  accepted: 'Đã chấp nhận',
  rejected: 'Đã từ chối',
  queued: 'Chờ gửi',
  blocked: 'Cần kiểm tra',
  sent: 'Đã gửi',
};
function mergeInbox(current: Row, incoming: Row) {
  const freshIds = new Set(incoming.notifications.map((n: Row) => n.id));
  return {
    ...incoming,
    notifications: [
      ...incoming.notifications,
      ...current.notifications.filter((n: Row) => !freshIds.has(n.id)),
    ].sort((a: Row, b: Row) => b.id - a.id),
  };
}

function Thread({
  feedback,
  messages,
  send,
}: {
  feedback: Row;
  messages: Row[];
  send: (id: string, message: string) => Promise<void>;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card>
      <Text style={styles.heading}>{feedback.message}</Text>
      <Text>
        {(
          {
            new: 'Chưa xử lý',
            in_progress: 'Đang xử lý',
            resolved: 'Đã giải quyết',
            rejected: 'Đã từ chối',
          } as Record<string, string>
        )[feedback.status] || feedback.status}
      </Text>
      {!messages.length && feedback.adminNote ? (
        <Text>Quản trị viên · {feedback.adminNote}</Text>
      ) : null}
      {messages.map((m) => (
        <View key={m.id}>
          <Text>
            {m.authorRole === 'admin' ? 'Quản trị viên' : 'Bạn'} ·{' '}
            {new Date(m.createdAt).toLocaleString('vi-VN')}
          </Text>
          <Text>{m.message}</Text>
        </View>
      ))}
      <TextInput
        accessibilityLabel="Nội dung trao đổi phản hồi"
        multiline
        maxLength={2000}
        style={styles.input}
        value={message}
        onChangeText={setMessage}
      />
      <AppButton
        title="Gửi trao đổi"
        disabled={busy || !message.trim()}
        onPress={() =>
          void (async () => {
            setBusy(true);
            try {
              await send(feedback.id, message);
              setMessage('');
            } catch (e) {
              Alert.alert('Chưa gửi được', String((e as Error).message));
            } finally {
              setBusy(false);
            }
          })()
        }
      />
    </Card>
  );
}

export default function DailyToolsScreen({ navigation, route }: any) {
  const {
    currentUser,
    dailyRequest,
    outbox,
    syncDrafts,
    removeDraft,
    retryDraft,
    submissions,
    feedbacks,
  } = useAppContext();
  const [data, setData] = useState<Row>({
    notifications: [],
    appeals: [],
    feedbackMessages: [],
    unreadCount: 0,
  });
  const [message, setMessage] = useState('');
  const [appealMessage, setAppealMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [hasOlder, setHasOlder] = useState(true);
  const selected = submissions.find(
    (s) => s.id === route?.params?.submissionId && s.userId === currentUser.id,
  );
  const load = async () => {
    const incoming = (await dailyRequest()).data;
    setData((current: Row) => mergeInbox(current, incoming));
  };
  useEffect(() => {
    let active = true;
    const refresh = () =>
      dailyRequest()
        .then((r) => {
          if (active) setData((current: Row) => mergeInbox(current, r.data));
        })
        .catch((e) => {
          if (active) setMessage(e.message);
        });
    setData({
      notifications: [],
      appeals: [],
      feedbackMessages: [],
      unreadCount: 0,
    });
    void refresh();
    const timer = setInterval(() => {
      setNow(Date.now());
      void refresh();
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [currentUser.id, dailyRequest]);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
      await load();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen scroll>
      <AppButton
        title="Quay lại"
        variant="light"
        onPress={() => navigation.goBack()}
      />
      <Text style={styles.title}>Thông báo và bản nháp</Text>
      {message ? <Text accessibilityRole="alert">{message}</Text> : null}
      <AppButton
        title="Tải lại và gửi bản nháp"
        disabled={busy}
        onPress={() => void run(syncDrafts)}
      />
      <AppButton
        title="Bật thông báo trên thiết bị"
        disabled={busy}
        variant="light"
        onPress={() =>
          void run(async () => {
            await enablePushNotifications(dailyRequest);
            Alert.alert(
              'Đã bật thông báo',
              'Bạn sẽ được thông báo khi có cập nhật mới.',
            );
          })
        }
      />
      {selected && (
        <Card>
          <Text style={styles.heading}>Khiếu nại lượt gửi {selected.id}</Text>
          <Text>Nêu nội dung cần kiểm tra. Bạn sẽ nhận kết quả tại đây.</Text>
          <TextInput
            accessibilityLabel="Nội dung khiếu nại"
            multiline
            maxLength={2000}
            style={styles.input}
            value={appealMessage}
            onChangeText={setAppealMessage}
          />
          <AppButton
            title="Gửi khiếu nại"
            disabled={busy || !appealMessage.trim()}
            onPress={() =>
              void run(async () => {
                await dailyRequest('/appeals', {
                  submissionId: selected.id,
                  message: appealMessage,
                });
                setAppealMessage('');
              })
            }
          />
        </Card>
      )}
      <Text style={styles.heading}>Bản nháp và lượt gửi sau</Text>
      {!outbox.length && (
        <Text>
          Chưa có bản nháp. Bạn có thể lưu ở màn hình Khai báo tái chế.
        </Text>
      )}
      {outbox.map((item) => {
        const input = item.payload as CreateSubmissionInput;
        const live = submissions.find((s) => s.id === item.resultId);
        const status = live?.status || item.result?.status;
        const expires = live?.expiredAt || item.result?.expiredAt;
        const token = live?.qrToken || item.result?.qrToken;
        const showQr =
          item.kind === 'submission' &&
          item.state === 'sent' &&
          token &&
          expires &&
          new Date(expires).getTime() > now &&
          status === 'CREATED';
        return (
          <Card key={item.id}>
            <Text style={styles.heading}>
              {item.kind === 'submission' ? 'Đóng góp tái chế' : 'Phản hồi'} ·{' '}
              {statusLabel[item.state]}
            </Text>
            <Text>{new Date(item.createdAt).toLocaleString('vi-VN')}</Text>
            <Text>
              {item.kind === 'submission'
                ? `${input.quantity} · Trạm ${input.binId}`
                : (item.payload as Row).message}
            </Text>
            {item.error && <Text>{item.error}</Text>}
            {item.resultId && <Text>Mã lượt gửi {item.resultId}</Text>}
            {showQr ? (
              <View style={{ alignItems: 'center', padding: 16 }}>
                <QRCode
                  size={190}
                  value={buildSubmissionQrPayload({
                    id: item.resultId!,
                    binId: input.binId,
                    qrToken: token!,
                    expiredAt: expires,
                  })}
                />
                <Text>
                  Hết hạn {new Date(expires!).toLocaleString('vi-VN')}
                </Text>
              </View>
            ) : item.state === 'sent' && item.kind === 'submission' ? (
              <Text>
                Kiểm tra kết quả trong lịch sử. Mã có thể đã dùng hoặc hết hạn.
              </Text>
            ) : null}
            {item.state === 'blocked' && (
              <AppButton
                title="Thử gửi lại"
                disabled={busy}
                onPress={() => void run(() => retryDraft(item.id))}
              />
            )}
            <AppButton
              title={
                item.state === 'sent'
                  ? 'Ẩn khỏi danh sách bản nháp'
                  : 'Xóa bản nháp'
              }
              disabled={busy}
              variant="light"
              onPress={() =>
                Alert.alert(
                  'Xóa bản nháp',
                  'Lượt đã gửi trên máy chủ vẫn được giữ trong lịch sử.',
                  [
                    { text: 'Giữ lại', style: 'cancel' },
                    {
                      text: 'Xóa',
                      style: 'destructive',
                      onPress: () => void run(() => removeDraft(item.id)),
                    },
                  ],
                )
              }
            />
          </Card>
        );
      })}
      <Text style={styles.heading}>
        Thông báo · {data.unreadCount} chưa đọc
      </Text>
      {data.notifications.map((n: Row) => (
        <Card key={n.id}>
          <Text style={styles.heading}>{n.title}</Text>
          <Text>{n.body}</Text>
          <Text>{new Date(n.createdAt).toLocaleString('vi-VN')}</Text>
          {!n.readAt && (
            <AppButton
              title="Đánh dấu đã đọc"
              disabled={busy}
              variant="light"
              onPress={() =>
                void run(async () => {
                  const result = await dailyRequest(
                    `/notifications/${n.id}/read`,
                    {},
                  );
                  setData((d: Row) => ({
                    ...d,
                    notifications: d.notifications.map((item: Row) =>
                      item.id === n.id ? result.data : item,
                    ),
                  }));
                })
              }
            />
          )}
        </Card>
      ))}
      {hasOlder && data.notifications.length >= 100 && (
        <AppButton
          title="Xem thông báo cũ hơn"
          disabled={busy}
          variant="light"
          onPress={() =>
            void run(async () => {
              const older = (
                await dailyRequest(
                  `?before=${data.notifications[data.notifications.length - 1].id}`,
                )
              ).data;
              setData((d: Row) => mergeInbox(d, older));
              if (older.notifications.length < 100) setHasOlder(false);
            })
          }
        />
      )}
      <Text style={styles.heading}>Khiếu nại của bạn</Text>
      {data.appeals.map((a: Row) => (
        <Card key={a.id}>
          <Text style={styles.heading}>{statusLabel[a.status]}</Text>
          <Text>{a.message}</Text>
          {a.adminResponse ? (
            <Text>
              {a.adminResponse} · Điều chỉnh {a.pointAdjustment} điểm
            </Text>
          ) : null}
        </Card>
      ))}
      <Text style={styles.heading}>Trao đổi phản hồi</Text>
      {feedbacks
        .filter((f) => f.userId === currentUser.id)
        .map((f) => (
          <Thread
            key={f.id}
            feedback={f}
            messages={data.feedbackMessages.filter(
              (m: Row) => m.feedbackId === f.id,
            )}
            send={async (id, text) => {
              await dailyRequest(`/feedback/${id}/messages`, { message: text });
              await load();
            }}
          />
        ))}
    </Screen>
  );
}
const styles = StyleSheet.create({
  title: {
    fontSize: 24,
    fontWeight: '800',
    color: colors.ink,
    marginVertical: 16,
  },
  heading: { fontSize: 17, fontWeight: '700', marginVertical: 12 },
  input: {
    borderWidth: 1,
    borderColor: '#8C8C8C',
    padding: 12,
    borderRadius: 12,
    minHeight: 72,
    marginVertical: 12,
  },
});
