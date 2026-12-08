import React, { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, TextInput, View } from 'react-native';
import { Card } from '../components/Card';
import { AppButton } from '../components/AppButton';
import { Screen } from '../components/Screen';
import { useAppContext } from '../context/AppContext';
import { colors } from '../theme/colors';

type Row = Record<string, any>;
const labels: Record<string, string> = {
  pending: 'Chờ duyệt',
  published: 'Đã xuất bản',
  hidden: 'Đã ẩn',
};
export default function EngagementScreen({ navigation }: any) {
  const { engagementRequest, currentUser } = useAppContext();
  const [data, setData] = useState<Row>();
  const [message, setMessage] = useState('');
  const [group, setGroup] = useState('');
  const [content, setContent] = useState('');
  const [parent, setParent] = useState<Row>();
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    setData(undefined);
    engagementRequest()
      .then((r) => {
        if (active) setData(r.data);
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, [engagementRequest, currentUser.id]);
  const run = async (path?: string, body?: Row) => {
    setBusy(true);
    setMessage('');
    try {
      if (path) await engagementRequest(path, body || {});
      setData((await engagementRequest()).data);
      return true;
    } catch (e) {
      const key = (e as Error).message;
      setMessage(
        (
          {
            CAMPAIGN_CLOSED: 'Chiến dịch đã đóng hoặc hết thời gian.',
            JOIN_COMMUNITY_FIRST: 'Hãy tham gia nhóm trước khi đăng bài.',
            INVALID_COMMUNITY_PARENT: 'Bài gốc chưa được duyệt hoặc đã ẩn.',
          } as Record<string, string>
        )[key] || key,
      );
      return false;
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
      <Text style={styles.title}>Cùng tham gia</Text>
      {message ? <Text accessibilityRole="alert">{message}</Text> : null}
      <AppButton
        title="Tải lại"
        disabled={busy}
        variant="light"
        onPress={() => void run()}
      />
      {!data ? (
        <Text>Đang tải chiến dịch và cộng đồng…</Text>
      ) : (
        <>
          <Text style={styles.heading}>Chiến dịch trong trường</Text>
          {!data.campaigns.length && (
            <Text>
              Chưa có chiến dịch. Các lượt đóng góp vẫn được ghi nhận bình
              thường.
            </Text>
          )}
          {data.campaigns.map((c: Row) => (
            <Card key={c.id}>
              <Text style={styles.heading}>{c.title}</Text>
              <Text>{c.description}</Text>
              <Text>
                {new Date(c.startsAt).toLocaleDateString('vi-VN')} –{' '}
                {new Date(c.endsAt).toLocaleDateString('vi-VN')}
              </Text>
              <Text>
                {c.participantCount} người từng tham gia ·{' '}
                {c.activeParticipantCount} đang tham gia
              </Text>
              {c.progress.map((p: Row) => (
                <Text key={p.unit}>
                  {p.quantity} {p.unit} được xác nhận · {p.submissions} lượt
                </Text>
              ))}
              <Text>
                Tham gia trước khi đóng góp để lượt gửi được tính cho chiến
                dịch.
              </Text>
              <AppButton
                title={c.joined ? 'Rời chiến dịch' : 'Tham gia chiến dịch'}
                disabled={
                  busy ||
                  (!c.joined &&
                    (c.status !== 'active' ||
                      new Date(c.endsAt).getTime() <= Date.now()))
                }
                variant={c.joined ? 'light' : 'primary'}
                onPress={() =>
                  void run(`/campaigns/${c.id}/${c.joined ? 'leave' : 'join'}`)
                }
              />
            </Card>
          ))}
          <Text style={styles.heading}>Cộng đồng</Text>
          {data.groups.map((g: Row) => (
            <Card key={g.id}>
              <Text style={styles.heading}>{g.name}</Text>
              <Text>{g.description}</Text>
              <Text>{g.memberCount} thành viên</Text>
              <AppButton
                title={g.joined ? 'Rời nhóm' : 'Tham gia nhóm'}
                disabled={busy}
                variant="light"
                onPress={() =>
                  void run(`/groups/${g.id}/${g.joined ? 'leave' : 'join'}`)
                }
              />
              {g.joined && (
                <AppButton
                  title={`Viết bài trong ${g.name}`}
                  disabled={busy}
                  variant="light"
                  onPress={() => {
                    setGroup(g.id);
                    setParent(undefined);
                  }}
                />
              )}
            </Card>
          ))}
          {group && (
            <Card>
              <Text style={styles.heading}>
                {parent ? 'Trả lời bài viết' : 'Bài viết mới'} ·{' '}
                {data.groups.find((g: Row) => g.id === group)?.name}
              </Text>
              {parent && <Text>{parent.message}</Text>}
              <TextInput
                accessibilityLabel="Nội dung cộng đồng"
                style={styles.input}
                multiline
                maxLength={2000}
                value={content}
                onChangeText={setContent}
              />
              <Text>Nội dung sẽ xuất hiện sau khi được kiểm duyệt.</Text>
              <AppButton
                title="Gửi để duyệt"
                disabled={busy || !content.trim()}
                onPress={() =>
                  void (async () => {
                    if (
                      await run('/messages', {
                        groupId: group,
                        message: content,
                        parentId: parent?.id || '',
                      })
                    ) {
                      setContent('');
                      setGroup('');
                      setParent(undefined);
                    }
                  })()
                }
              />
              <AppButton
                title="Đóng phần soạn bài"
                variant="light"
                onPress={() => {
                  setGroup('');
                  setParent(undefined);
                }}
              />
            </Card>
          )}
          {data.messages
            .filter((m: Row) => !m.parentId)
            .map((m: Row) => (
              <Card key={m.id}>
                <Text style={styles.heading}>
                  {m.authorName} ·{' '}
                  {data.groups.find((g: Row) => g.id === m.groupId)?.name}
                </Text>
                <Text>
                  {labels[m.status]} ·{' '}
                  {new Date(m.createdAt).toLocaleString('vi-VN')}
                </Text>
                <Text>{m.message}</Text>
                {m.userId === currentUser.id && m.moderationNote ? (
                  <Text>Quản trị viên · {m.moderationNote}</Text>
                ) : null}
                {data.messages
                  .filter((r: Row) => r.parentId === m.id)
                  .map((r: Row) => (
                    <View key={r.id} style={styles.reply}>
                      <Text>
                        {r.authorName} · {labels[r.status]}
                      </Text>
                      <Text>{r.message}</Text>
                    </View>
                  ))}
                {m.status === 'published' &&
                  data.groups.find((g: Row) => g.id === m.groupId)?.joined && (
                    <AppButton
                      title="Trả lời bài viết"
                      disabled={busy}
                      variant="light"
                      onPress={() => {
                        setGroup(m.groupId);
                        setParent(m);
                      }}
                    />
                  )}
              </Card>
            ))}
          <Text style={styles.heading}>Tác động đã ghi nhận</Text>
          <Card>
            <Text>{data.impact.methodology}</Text>
            {data.impact.confirmedByUnit.map((q: Row) => (
              <Text key={q.unit}>
                {q.quantity} {q.unit} · {q.submissions} lượt được xác minh
              </Text>
            ))}
            <Text>Đối tác thực nhận {data.impact.receivedWeightKg} kg</Text>
            <Text>
              CO2 ước tính ·{' '}
              {data.impact.estimatedCo2Kg === null
                ? 'Chưa có hệ số áp dụng'
                : `${data.impact.estimatedCo2Kg} kg CO2e`}
            </Text>
            <Text>
              {data.impact.unestimatedWeightKg} kg vật liệu chưa có hệ số.
            </Text>
            {Array.from(
              new Set<string>(
                data.impact.receipts
                  .map((r: Row) => r.sourceUrl)
                  .filter(Boolean),
              ),
            ).map((url) => (
              <AppButton
                key={url}
                title="Xem nguồn hệ số tác động"
                variant="light"
                onPress={() => void Linking.openURL(url)}
              />
            ))}
          </Card>
        </>
      )}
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
  heading: { fontSize: 18, fontWeight: '700', marginVertical: 12 },
  input: {
    minHeight: 96,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.muted,
    borderRadius: 12,
    marginVertical: 12,
  },
  reply: {
    marginLeft: 12,
    paddingVertical: 8,
    borderLeftWidth: 2,
    borderColor: colors.line,
    paddingLeft: 12,
  },
});
