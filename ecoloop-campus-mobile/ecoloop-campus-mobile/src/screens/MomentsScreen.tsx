import React, { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Alert, FlatList, RefreshControl, StyleSheet, View } from 'react-native';
import { AppButton } from '../components/AppButton';
import { ListGroup, ListRow } from '../components/List';
import { DEFAULT_BOTTOM_CLEARANCE } from '../components/layoutMetrics';
import { MomentCard } from '../components/MomentCard';
import { MomentComposer } from '../components/MomentComposer';
import { MomentOptionDone, MomentOptionsSheet } from '../components/MomentOptionsSheet';
import { MutedPeopleSheet } from '../components/MutedPeopleSheet';
import { EmptyState, LoadingState, Notice } from '../components/Notice';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { useToast } from '../components/Toast';
import { useAppContext } from '../context/AppContext';
import { createMomentFeed } from '../services/momentFeed';
import { isMomentsUnsupported, Moment, MomentAuthor, withLike } from '../services/moments';
import { colors } from '../theme/colors';

type Tab = 'everyone' | 'mine';

const TABS: ReadonlyArray<{ id: Tab; label: string }> = [
  { id: 'everyone', label: 'Mọi người' },
  { id: 'mine', label: 'Của tôi' },
];

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export default function MomentsScreen() {
  const { moments: api, currentUser } = useAppContext();
  const { showToast } = useToast();

  const [tab, setTab] = useState<Tab>('everyone');
  const [composing, setComposing] = useState(false);
  const [selected, setSelected] = useState<Moment | null>(null);
  const [muted, setMuted] = useState<MomentAuthor[]>([]);
  const [mutedVisible, setMutedVisible] = useState(false);
  const listRef = useRef<FlatList<Moment>>(null);

  // Đổi tài khoản thì có danh sách mới, không lẫn bài của người trước.
  const feeds = useMemo(
    () => ({
      everyone: createMomentFeed(before => api.load({ before })),
      mine: createMomentFeed(before => api.load({ before, mine: true })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [api, currentUser.id]
  );
  const feed = feeds[tab];
  const { items, loaded, busy, error, failed, nextCursor } = useSyncExternalStore(feed.subscribe, feed.getState);
  const unsupported = !loaded && isMomentsUnsupported(error);

  const loadMuted = useCallback(() => {
    // Không tải được thì chỉ thiếu hàng "Người bạn đã ẩn"; kéo xuống để tải lại.
    api.loadMuted().then(setMuted, () => undefined);
  }, [api]);

  useEffect(() => {
    if (!feed.getState().loaded) feed.reload();
    if (tab === 'mine') loadMuted();
  }, [feed, loadMuted, tab]);

  const refresh = () => {
    feed.reload();
    if (tab === 'mine') loadMuted();
  };

  const updateAll = useCallback(
    (change: (items: Moment[]) => Moment[]) => {
      feeds.everyone.update(change);
      feeds.mine.update(change);
    },
    [feeds]
  );

  const likingRef = useRef(new Set<string>());
  const toggleLike = useCallback(
    async (moment: Moment) => {
      if (likingRef.current.has(moment.id)) return;
      likingRef.current.add(moment.id);
      const replace = (next: (item: Moment) => Moment) =>
        updateAll(list => list.map(item => (item.id === moment.id ? next(item) : item)));
      replace(item => withLike(item, !moment.liked));
      try {
        const result = await api.setLike(moment.id, !moment.liked);
        replace(item => ({ ...item, ...result }));
      } catch (failure) {
        if ((failure as { code?: string }).code === 'MOMENT_NOT_FOUND') {
          updateAll(list => list.filter(item => item.id !== moment.id));
          showToast('Bài này không còn nữa.', 'info');
        } else {
          replace(item => withLike(item, moment.liked));
          Alert.alert('Chưa thả tim được', messageOf(failure));
        }
      } finally {
        likingRef.current.delete(moment.id);
      }
    },
    [api, showToast, updateAll]
  );

  const finishOption = (moment: Moment, done: MomentOptionDone) => {
    setSelected(null);
    if (done === 'muted') {
      updateAll(list => list.filter(item => item.author.id !== moment.author.id));
      showToast(`Đã ẩn bài của ${moment.author.name}. Mở mục Của tôi để hiện lại.`);
      return;
    }
    updateAll(list => list.filter(item => item.id !== moment.id));
    showToast(done === 'deleted' ? 'Đã xoá bài' : 'Đã gửi báo cáo. Bạn sẽ không thấy bài này nữa.');
  };

  const finishPublish = (moment: Moment) => {
    setComposing(false);
    updateAll(list => [moment, ...list.filter(item => item.id !== moment.id)]);
    // Bài mới nằm trên cùng; đang đọc ở giữa danh sách thì đưa về đầu để thấy bài vừa đăng.
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
    showToast('Đã đăng bài');
  };

  const unmute = async (person: MomentAuthor) => {
    await api.setMuted(person.id, false);
    const rest = muted.filter(item => item.id !== person.id);
    setMuted(rest);
    if (!rest.length) setMutedVisible(false);
    // Bài của người này nằm rải rác trong bảng tin, nên đọc lại từ đầu.
    feeds.everyone.reload();
  };

  const renderEmpty = () => {
    if (unsupported) {
      return (
        <EmptyState
          icon="images-outline"
          title="Chưa dùng được"
          message="Máy chủ của trường chưa có mục Khoảnh khắc. Bạn quay lại sau khi máy chủ được cập nhật nhé."
          actionLabel="Thử lại"
          onAction={feed.retry}
        />
      );
    }
    if (error) return null;
    if (!loaded) return <LoadingState label="Đang tải khoảnh khắc…" />;
    return tab === 'mine' ? (
      <EmptyState
        icon="images-outline"
        mascot="wave"
        title="Bạn chưa đăng khoảnh khắc nào"
        message="Chụp một điều hay ở trường rồi kể cho mọi người."
        actionLabel="Đăng bài đầu tiên"
        onAction={() => setComposing(true)}
      />
    ) : (
      <EmptyState
        icon="images-outline"
        mascot="wave"
        title="Chưa có khoảnh khắc nào"
        message="Hãy là người đầu tiên chia sẻ một điều hay ở trường."
        actionLabel="Đăng bài đầu tiên"
        onAction={() => setComposing(true)}
      />
    );
  };

  const problem = Boolean(error) && !unsupported ? (
    <Notice
      tone="danger"
      title={failed === 'more' ? 'Chưa tải được bài cũ hơn' : 'Chưa tải được khoảnh khắc'}
      message={messageOf(error)}
      actionLabel="Thử lại"
      onAction={feed.retry}
    />
  ) : null;

  return (
    <Screen
      title="Khoảnh khắc"
      noPadding
      headerRight={unsupported ? undefined : <AppButton title="Đăng" icon="camera" size="sm" accessibilityLabel="Đăng khoảnh khắc" onPress={() => setComposing(true)} />}
    >
      <FlatList
        ref={listRef}
        // Mỗi mục có vị trí cuộn riêng.
        key={tab}
        data={items}
        keyExtractor={item => item.id}
        renderItem={({ item }) => <MomentCard moment={item} onLike={toggleLike} onOptions={setSelected} />}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={Separator}
        showsVerticalScrollIndicator={false}
        // Ảnh nặng hơn chữ nhiều: chỉ giữ vài bài quanh chỗ đang xem.
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        onEndReached={feed.loadMore}
        onEndReachedThreshold={0.6}
        refreshControl={
          <RefreshControl refreshing={loaded && busy === 'reload'} onRefresh={refresh} colors={[colors.brand]} tintColor={colors.brand} />
        }
        ListHeaderComponent={
          <View style={styles.header}>
            <SegmentedControl options={TABS} value={tab} onChange={setTab} label="Xem khoảnh khắc của" />
            {tab === 'mine' && muted.length ? (
              <ListGroup>
                <ListRow title={`Người bạn đã ẩn (${muted.length})`} icon="eye-off-outline" onPress={() => setMutedVisible(true)} />
              </ListGroup>
            ) : null}
            {failed === 'reload' ? problem : null}
          </View>
        }
        ListEmptyComponent={renderEmpty()}
        ListFooterComponent={
          failed === 'more' ? (
            <View style={styles.footer}>{problem}</View>
          ) : items.length && nextCursor ? (
            <LoadingState label="Đang tải bài cũ hơn…" />
          ) : null
        }
      />

      <MomentComposer visible={composing} publish={api.publish} onClose={() => setComposing(false)} onPublished={finishPublish} />
      <MomentOptionsSheet moment={selected} api={api} onClose={() => setSelected(null)} onDone={finishOption} />
      <MutedPeopleSheet visible={mutedVisible} people={muted} onUnmute={unmute} onClose={() => setMutedVisible(false)} />
    </Screen>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  content: { flexGrow: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: DEFAULT_BOTTOM_CLEARANCE },
  header: { gap: 14, paddingBottom: 14 },
  separator: { height: 14 },
  footer: { paddingTop: 14 },
});
