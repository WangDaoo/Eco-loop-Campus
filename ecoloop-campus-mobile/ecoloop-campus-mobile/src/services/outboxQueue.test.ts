import assert from 'node:assert/strict';
import test from 'node:test';
import { createOutboxQueue, OutboxItem } from './outboxQueue';

function setup() {
  const values = new Map<string, string>();
  let id = 0;
  const removed: string[] = [];
  const storage = {
    getItem: async (key: string) => values.get(key) || null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
  };
  const files = {
    pin: async (uri: string) => `file:///pinned/${uri.split('/').pop()}`,
    remove: async (uri: string) => {
      removed.push(uri);
    },
  };
  return {
    queue: createOutboxQueue(
      storage,
      files,
      () => `test-request-0000000${++id}`,
    ),
    storage,
    files,
    removed,
  };
}
const input = {
  binId: 'bin',
  wasteTypeId: 'paper',
  quantity: 2,
  proofImageUrl: 'file:///cache/photo.jpg',
};

test('outbox survives restart, pins image and sends a stable idempotency key', async () => {
  const { queue, storage, files } = setup();
  const item = await queue.enqueue('a', 'submission', input);
  assert.equal(
    (item.payload as typeof input).proofImageUrl,
    'file:///pinned/photo.jpg',
  );
  const restarted = createOutboxQueue(storage, files, () => 'unused');
  const calls: OutboxItem[] = [];
  await restarted.flush('a', () => 'a', {
    upload: async () => '/uploads/photo.jpg',
    send: async (i) => {
      calls.push(i);
      return {
        id: 'server-id',
        qrToken: 'REAL-QR',
        expiredAt: new Date('2027-01-01'),
        status: 'CREATED',
      };
    },
  });
  assert.equal(calls[0].payload.clientRequestId, item.id);
  assert.equal(calls[0].payload.clientOwnerId, 'a');
  const saved = (await restarted.list('a'))[0];
  assert.equal(saved.result?.qrToken, 'REAL-QR');
  assert.equal(saved.state, 'sent');
  assert.equal((await restarted.list('b')).length, 0);
});

test('lost response retries server create without uploading twice or generating another key', async () => {
  const { queue } = setup();
  await queue.enqueue('a', 'submission', input);
  let uploads = 0,
    sends = 0;
  const keys: string[] = [];
  const transport = {
    upload: async () => {
      uploads++;
      return '/uploads/photo.jpg';
    },
    send: async (i: OutboxItem) => {
      sends++;
      keys.push(i.id);
      if (sends === 1) throw new Error('Network lost after commit');
      return { id: 'one-submission' };
    },
  };
  await queue.flush('a', () => 'a', transport);
  assert.equal((await queue.list('a'))[0].state, 'queued');
  await queue.flush('a', () => 'a', transport);
  assert.equal(uploads, 1);
  assert.equal(keys[0], keys[1]);
  assert.equal((await queue.list('a'))[0].resultId, 'one-submission');
});

test('switching accounts during upload prevents the old draft from being sent', async () => {
  const { queue } = setup();
  await queue.enqueue('a', 'submission', input);
  let active = 'a',
    sent = 0;
  await queue.flush('a', () => active, {
    upload: async () => {
      active = 'b';
      return '/uploads/photo.jpg';
    },
    send: async () => {
      sent++;
      return { id: 'wrong-account' };
    },
  });
  assert.equal(sent, 0);
  assert.equal((await queue.list('a'))[0].state, 'queued');
  assert.deepEqual(await queue.list('b'), []);
});

test('queue serializes concurrent enqueues and excludes duplicate flushes', async () => {
  const { queue } = setup();
  await Promise.all(
    Array.from({ length: 8 }, () =>
      queue.enqueue('a', 'feedback', { type: 'other', message: 'Kiểm tra' }),
    ),
  );
  let sent = 0;
  const transport = {
    upload: async () => '',
    send: async () => {
      sent++;
      return { id: `result-${sent}` };
    },
  };
  await Promise.all([
    queue.flush('a', () => 'a', transport),
    queue.flush('a', () => 'a', transport),
  ]);
  assert.equal(sent, 8);
  assert.equal(
    (await queue.list('a')).filter((i) => i.state === 'sent').length,
    8,
  );
});

test('permanent validation failures are blocked while an expired login stays queued', async () => {
  const { queue } = setup();
  const a = await queue.enqueue('a', 'feedback', {
    type: 'other',
    message: 'A',
  });
  await queue.enqueue('a', 'feedback', { type: 'other', message: 'B' });
  let calls = 0;
  await queue.flush('a', () => 'a', {
    upload: async () => '',
    send: async () => {
      calls++;
      throw Object.assign(
        new Error(calls === 1 ? 'Validation' : 'Session expired'),
        { status: calls === 1 ? 400 : 401 },
      );
    },
  });
  const items = await queue.list('a');
  assert.equal(items.find((i) => i.id === a.id)?.state, 'blocked');
  assert.equal(items.filter((i) => i.state === 'queued').length, 1);
  await queue.retry('a', a.id);
  assert.equal(
    (await queue.list('a')).find((i) => i.id === a.id)?.state,
    'queued',
  );
});
