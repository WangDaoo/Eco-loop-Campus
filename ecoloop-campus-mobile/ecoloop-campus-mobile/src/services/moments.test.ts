import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MOMENT_REPORT_REASONS,
  describeMomentAuthor,
  isMomentsUnsupported,
  mergeMoments,
  momentFrameRatio,
  momentResizeActions,
  momentStatusNote,
  momentTimeLabel,
  newMomentRequestId,
  normalizeMoment,
  withLike,
} from './moments';

const row = {
  id: 'moment-1',
  caption: 'Dọn sân trường sáng nay',
  imageUrl: '/uploads/moments/abc.jpg',
  imageWidth: 1280,
  imageHeight: 960,
  status: 'published',
  moderationNote: null,
  createdAt: '2027-01-02T01:00:00+00:00',
  author: { id: 'student-1', name: 'Nguyễn An', group: 'Khoa Công nghệ thông tin', role: 'student', avatarUrl: '/uploads/profile-photos/a.jpg' },
  likeCount: 3,
  liked: true,
  mine: false,
};

test('normalizeMoment turns server paths into addresses the phone can open', () => {
  const moment = normalizeMoment(row, 'https://eco.example/');
  assert.equal(moment.imageUrl, 'https://eco.example/uploads/moments/abc.jpg');
  assert.equal(moment.author.avatarUrl, 'https://eco.example/uploads/profile-photos/a.jpg');
  assert.equal(moment.createdAt.toISOString(), '2027-01-02T01:00:00.000Z');
  assert.equal(moment.likeCount, 3);
  assert.equal(moment.liked, true);
  assert.equal(moment.moderationNote, '');
});

test('normalizeMoment survives missing author details and an unknown status', () => {
  const moment = normalizeMoment({ id: 'x', status: 'something-new', author: null, likeCount: 'abc' }, 'http://h');
  assert.equal(moment.status, 'published');
  assert.equal(moment.author.name, 'Thành viên Eco-loop');
  assert.equal(moment.likeCount, 0);
  assert.equal(moment.caption, '');
});

test('mergeMoments adds the next page without repeating posts and keeps the newest copy', () => {
  const first = [normalizeMoment({ ...row, id: 'a' }, ''), normalizeMoment({ ...row, id: 'b', likeCount: 1 }, '')];
  const next = [normalizeMoment({ ...row, id: 'b', likeCount: 9 }, ''), normalizeMoment({ ...row, id: 'c' }, '')];
  const merged = mergeMoments(first, next);
  assert.deepEqual(merged.map(item => item.id), ['a', 'b', 'c']);
  assert.equal(merged[1].likeCount, 9);
});

test('withLike changes the count once and never drops below zero', () => {
  const moment = normalizeMoment({ ...row, liked: false, likeCount: 0 }, '');
  const liked = withLike(moment, true);
  assert.deepEqual([liked.liked, liked.likeCount], [true, 1]);
  assert.equal(withLike(liked, true), liked);
  assert.deepEqual([withLike(liked, false).liked, withLike(liked, false).likeCount], [false, 0]);
  assert.equal(withLike({ ...moment, liked: true }, false).likeCount, 0);
});

test('momentFrameRatio keeps very tall and very wide photos readable in the feed', () => {
  assert.equal(momentFrameRatio(1000, 1000), 1);
  assert.equal(momentFrameRatio(500, 1280), 0.8);
  assert.equal(momentFrameRatio(1280, 300), 1.9);
  assert.equal(momentFrameRatio(0, 0), 1);
});

test('momentResizeActions only shrinks, along the long side', () => {
  assert.deepEqual(momentResizeActions(4000, 3000), [{ resize: { width: 1280 } }]);
  assert.deepEqual(momentResizeActions(3000, 4000), [{ resize: { height: 1280 } }]);
  assert.deepEqual(momentResizeActions(1280, 720), []);
});

test('momentTimeLabel reads like people speak and falls back to the date', () => {
  const now = new Date(2027, 0, 20, 12, 0, 0);
  const ago = (ms: number) => momentTimeLabel(new Date(now.getTime() - ms), now);
  const minute = 60_000;
  assert.equal(ago(20_000), 'Vừa xong');
  assert.equal(ago(-5 * minute), 'Vừa xong');
  assert.equal(ago(5 * minute), '5 phút trước');
  assert.equal(ago(3 * 60 * minute), '3 giờ trước');
  assert.equal(ago(2 * 24 * 60 * minute), '2 ngày trước');
  assert.equal(ago(8 * 24 * 60 * minute), '12/01/2027');
  assert.equal(momentTimeLabel(new Date('not a date'), now), '');
});

test('describeMomentAuthor shows the role for staff and the class for students', () => {
  const author = normalizeMoment(row, '').author;
  assert.equal(describeMomentAuthor(author), 'Khoa Công nghệ thông tin');
  assert.equal(describeMomentAuthor({ ...author, role: 'volunteer' }), 'Tình nguyện viên');
  assert.equal(describeMomentAuthor({ ...author, role: 'admin' }), 'Quản trị viên');
  assert.equal(describeMomentAuthor({ ...author, group: '' }), 'Sinh viên');
});

test('momentStatusNote tells the owner why a post is not shown', () => {
  assert.equal(momentStatusNote({ status: 'published', moderationNote: '' }), undefined);
  assert.match(momentStatusNote({ status: 'held', moderationNote: '' })!.message, /Quản trị viên/);
  assert.match(momentStatusNote({ status: 'hidden', moderationNote: 'Ảnh lộ thông tin cá nhân' })!.message, /Ảnh lộ thông tin cá nhân/);
});

test('request ids match what the server accepts and do not repeat', () => {
  const ids = new Set(Array.from({ length: 200 }, () => newMomentRequestId()));
  assert.equal(ids.size, 200);
  for (const id of ids) assert.match(id, /^[A-Za-z0-9_-]{16,100}$/);
});

test('report reasons are exactly the ones the server knows', () => {
  assert.deepEqual(MOMENT_REPORT_REASONS.map(item => item.id).sort(), ['harassment', 'inappropriate', 'other', 'privacy', 'spam']);
});

test('isMomentsUnsupported tells an old server apart from a deleted post', () => {
  assert.equal(isMomentsUnsupported({ status: 404, code: 'Not Found' }), true);
  assert.equal(isMomentsUnsupported({ status: 404, code: 'HTTP_404' }), true);
  assert.equal(isMomentsUnsupported({ status: 404, code: 'MOMENT_NOT_FOUND' }), false);
  assert.equal(isMomentsUnsupported({ status: 500, code: '' }), false);
  assert.equal(isMomentsUnsupported(new Error('mạng')), false);
  assert.equal(isMomentsUnsupported(undefined), false);
});
