import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { createBackendMobileStore } from './backendMobileStore';
import { MOMENT_ERROR_MESSAGES } from './momentsApi';
import { isMomentsUnsupported } from './moments';

const storage = { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined };
const row = {
  id: 'm 1', caption: 'Chào', imageUrl: '/uploads/moments/a.jpg', imageWidth: 10, imageHeight: 10, status: 'published',
  createdAt: '2027-01-02T01:00:00+00:00', author: { id: 'u1', name: 'An' }, likeCount: 0, liked: false, mine: true,
};

function setup(reply: (url: string, init: any) => { status?: number; body: unknown }) {
  const calls: Array<{ method: string; path: string; body: any; headers: any }> = [];
  const store = createBackendMobileStore({
    baseUrl: 'http://server', storage, initialToken: 'session',
    fetcher: async (url, init) => {
      calls.push({ method: init.method ?? 'GET', path: url.replace('http://server', ''), body: init.body, headers: init.headers });
      const { status = 200, body } = reply(url, init);
      return { ok: status < 400, status, json: async () => body };
    },
  });
  return { calls, moments: store.moments };
}

test('the feed is loaded page by page from its own endpoint', async () => {
  const { calls, moments } = setup(() => ({ body: { items: [row], nextCursor: 'next+page' } }));
  const first = await moments.load();
  assert.equal(first.items[0].imageUrl, 'http://server/uploads/moments/a.jpg');
  assert.equal(first.nextCursor, 'next+page');
  await moments.load({ before: 'next+page', mine: true });
  assert.deepEqual(calls.map(call => call.path), ['/api/mobile/moments', '/api/mobile/moments?before=next%2Bpage&mine=true']);
  assert.equal(calls[0].headers.Authorization, 'Bearer session');
});

test('a page without a cursor is the last page', async () => {
  const { moments } = setup(() => ({ body: { items: [], nextCursor: null } }));
  assert.deepEqual(await moments.load(), { items: [], nextCursor: undefined });
});

test('publishing sends the photo, the trimmed text and the request id', async () => {
  const sent: Array<[string, unknown]> = [];
  const original = globalThis.FormData;
  globalThis.FormData = class { append(name: string, value: unknown) { sent.push([name, value]); } } as any;
  try {
    const { calls, moments } = setup(() => ({ status: 201, body: { moment: row } }));
    const moment = await moments.publish({ imageUri: 'file:///photo.jpg', caption: '  Chào  ', clientRequestId: 'request-1234567890' });
    assert.equal(moment.id, 'm 1');
    assert.deepEqual([calls[0].method, calls[0].path], ['POST', '/api/mobile/moments']);
    assert.deepEqual(sent, [
      ['caption', 'Chào'],
      ['clientRequestId', 'request-1234567890'],
      ['file', { uri: 'file:///photo.jpg', name: 'khoanh-khac.jpg', type: 'image/jpeg' }],
    ]);
  } finally {
    globalThis.FormData = original;
  }
});

test('likes, deletion, reports and hidden people use the matching endpoints', async () => {
  const { calls, moments } = setup(url => url.endsWith('/like')
    ? { body: { liked: true, likeCount: 4 } }
    : url.endsWith('/mutes') ? { body: { people: [{ id: 'u2', name: 'Bình', avatarUrl: '/uploads/b.jpg' }] } } : { body: { ok: true } });
  assert.deepEqual(await moments.setLike('m 1', true), { liked: true, likeCount: 4 });
  await moments.setLike('m 1', false);
  await moments.remove('m 1');
  await moments.report('m 1', 'privacy', '  Lộ thẻ sinh viên ');
  const people = await moments.loadMuted();
  assert.equal(people[0].avatarUrl, 'http://server/uploads/b.jpg');
  await moments.setMuted('u/2', true);
  await moments.setMuted('u/2', false);
  assert.deepEqual(calls.map(call => `${call.method} ${call.path}`), [
    'PUT /api/mobile/moments/m%201/like',
    'DELETE /api/mobile/moments/m%201/like',
    'DELETE /api/mobile/moments/m%201',
    'POST /api/mobile/moments/m%201/report',
    'GET /api/mobile/moments/mutes',
    'PUT /api/mobile/moments/mutes/u%2F2',
    'DELETE /api/mobile/moments/mutes/u%2F2',
  ]);
  assert.deepEqual(JSON.parse(calls[3].body), { reason: 'privacy', note: 'Lộ thẻ sinh viên' });
});

test('server error codes reach people as Vietnamese sentences', async () => {
  const { moments } = setup(() => ({ status: 429, body: { detail: 'MOMENT_DAILY_LIMIT' } }));
  await assert.rejects(() => moments.load(), (error: any) => {
    assert.equal(error.code, 'MOMENT_DAILY_LIMIT');
    assert.equal(error.message, MOMENT_ERROR_MESSAGES.MOMENT_DAILY_LIMIT);
    return true;
  });
});

test('a server without the feature is recognised', async () => {
  const { moments } = setup(() => ({ status: 404, body: { detail: 'Not Found' } }));
  await assert.rejects(() => moments.load(), error => isMomentsUnsupported(error));
});

test('every code the server can send to the app has a Vietnamese message', () => {
  const server = readFileSync(join(__dirname, '../../../../backend/moments.py'), 'utf8');
  const codes = new Set(server.match(/"(?:MOMENT_[A-Z_]+|INVALID_[A-Z_]+|PROFILE_INCOMPLETE)"/g)?.map(code => code.slice(1, -1)));
  // Hai mã này chỉ có ở phần quản trị.
  const adminOnly = ['INVALID_MOMENT_STATUS', 'MOMENT_REASON_REQUIRED'];
  assert.ok(codes.size >= 10);
  const missing = [...codes].filter(code => !adminOnly.includes(code) && !(code in MOMENT_ERROR_MESSAGES));
  assert.deepEqual(missing, []);
});
