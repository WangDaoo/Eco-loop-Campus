import assert from 'node:assert/strict';
import test from 'node:test';
import { createMomentFeed } from './momentFeed';
import { Moment, MomentPage, withLike } from './moments';

function moment(id: string, extra: Partial<Moment> = {}): Moment {
  return {
    id,
    caption: '',
    imageWidth: 4,
    imageHeight: 3,
    status: 'published',
    moderationNote: '',
    createdAt: new Date('2027-01-02T08:00:00Z'),
    author: { id: 'sv1', name: 'Minh Anh', group: '', role: 'student' },
    likeCount: 0,
    liked: false,
    mine: false,
    ...extra,
  };
}

/** Máy chủ giả: mỗi lần gọi chờ đến khi bài kiểm thử trả lời, để dựng được các tình huống trả lời muộn. */
function fakeServer() {
  const calls: Array<{ before?: string; answer(page: MomentPage): Promise<void>; fail(message: string): Promise<void> }> = [];
  const settle = () => new Promise<void>(resolve => setImmediate(resolve));
  const load = (before?: string) =>
    new Promise<MomentPage>((resolve, reject) => {
      calls.push({
        before,
        answer: async page => { resolve(page); await settle(); },
        fail: async message => { reject(new Error(message)); await settle(); },
      });
    });
  return { calls, load };
}

const ids = (feed: ReturnType<typeof createMomentFeed>) => feed.getState().items.map(item => item.id);

test('the first load shows a spinner, then the posts', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  assert.deepEqual(feed.getState(), { items: [], loaded: false });
  let changes = 0;
  const stop = feed.subscribe(() => { changes += 1; });

  feed.reload();
  assert.equal(feed.getState().busy, 'reload');
  await calls[0].answer({ items: [moment('b'), moment('a')], nextCursor: 'c1' });

  assert.deepEqual(ids(feed), ['b', 'a']);
  assert.equal(feed.getState().busy, undefined);
  assert.equal(feed.getState().loaded, true);
  assert.equal(changes, 2);
  stop();
  feed.reload();
  assert.equal(changes, 2);
});

test('the next page is added below and the last page stops asking', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.reload();
  await calls[0].answer({ items: [moment('c'), moment('b')], nextCursor: 'c1' });

  feed.loadMore();
  feed.loadMore();
  assert.equal(calls.length, 2, 'scrolling on while a page is loading must not ask twice');
  assert.equal(calls[1].before, 'c1');
  await calls[1].answer({ items: [moment('b'), moment('a')] });

  assert.deepEqual(ids(feed), ['c', 'b', 'a']);
  feed.loadMore();
  assert.equal(calls.length, 2);
});

test('a failed page waits for the retry button instead of asking again on every scroll', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.reload();
  await calls[0].answer({ items: [moment('b')], nextCursor: 'c1' });
  feed.loadMore();
  await calls[1].fail('Mất mạng');

  assert.equal((feed.getState().error as Error).message, 'Mất mạng');
  assert.equal(feed.getState().failed, 'more');
  feed.loadMore();
  assert.equal(calls.length, 2);
  assert.deepEqual(ids(feed), ['b'], 'the posts already on screen stay');

  feed.retry();
  assert.equal(calls[2].before, 'c1');
  assert.equal(feed.getState().error, undefined);
  await calls[2].answer({ items: [moment('a')] });
  assert.deepEqual(ids(feed), ['b', 'a']);
});

test('retry after a failed first load starts from the top', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.reload();
  await calls[0].fail('Mất mạng');
  assert.equal(feed.getState().loaded, false);
  feed.retry();
  assert.equal(calls[1].before, undefined);
  await calls[1].answer({ items: [moment('a')] });
  assert.deepEqual(ids(feed), ['a']);
});

test('pulling to refresh while an older page is loading drops the late page', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.reload();
  await calls[0].answer({ items: [moment('b')], nextCursor: 'old' });
  feed.loadMore();
  feed.reload();
  await calls[2].answer({ items: [moment('d'), moment('c')], nextCursor: 'new' });
  await calls[1].answer({ items: [moment('a')], nextCursor: 'older' });

  assert.deepEqual(ids(feed), ['d', 'c']);
  assert.equal(feed.getState().nextCursor, 'new');
});

test('a like tapped while refreshing is not undone by the older answer', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.reload();
  await calls[0].answer({ items: [moment('a')] });
  feed.reload();
  feed.update(items => items.map(item => withLike(item, true)));
  await calls[1].answer({ items: [moment('a')] });

  assert.equal(feed.getState().items[0].liked, true);
  assert.equal(calls.length, 3, 'the list is read once more so it also has what changed on the server');
  await calls[2].answer({ items: [moment('a', { liked: true, likeCount: 5 })] });
  assert.equal(feed.getState().items[0].likeCount, 5);
  assert.equal(feed.getState().busy, undefined);
});

test('updates before the first load are left to that load', async () => {
  const { calls, load } = fakeServer();
  const feed = createMomentFeed(load);
  feed.update(items => [moment('new'), ...items]);
  assert.deepEqual(ids(feed), []);
  feed.reload();
  await calls[0].answer({ items: [moment('new')] });
  assert.deepEqual(ids(feed), ['new']);
});
