import { CreateFeedbackInput, CreateSubmissionInput } from '../types';

export type OutboxItem = {
  id: string;
  ownerId: string;
  kind: 'submission' | 'feedback';
  payload: CreateSubmissionInput | CreateFeedbackInput;
  state: 'queued' | 'blocked' | 'sent';
  createdAt: string;
  error?: string;
  resultId?: string;
  result?: { qrToken: string; expiredAt: string; status: string };
};
type Storage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
};
type Files = {
  pin(uri: string, owner: string, id: string): Promise<string>;
  remove(uri: string): Promise<void>;
};
type Transport = {
  upload(uri: string, owner: string): Promise<string>;
  send(
    item: OutboxItem,
  ): Promise<{
    id: string;
    qrToken?: string;
    expiredAt?: Date;
    status?: string;
  }>;
};

export function createOutboxQueue(
  storage: Storage,
  files: Files,
  newId: () => string,
) {
  let pending = Promise.resolve();
  let flight: Promise<void> | undefined;
  let sendingId: string | undefined;
  const key = (owner: string) =>
    `ecoloop_outbox_v1_${encodeURIComponent(owner)}`;
  const read = async (owner: string): Promise<OutboxItem[]> =>
    JSON.parse((await storage.getItem(key(owner))) || '[]');
  const serialize = <T>(action: () => Promise<T>) => {
    const result = pending.then(action);
    pending = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  const update = (owner: string, id: string, change: Partial<OutboxItem>) =>
    serialize(async () => {
      const items = await read(owner);
      const index = items.findIndex((item) => item.id === id);
      if (index < 0) throw new Error('Không tìm thấy bản nháp.');
      items[index] = { ...items[index], ...change };
      await storage.setItem(key(owner), JSON.stringify(items));
    });
  const list = (owner: string) => serialize(() => read(owner));
  return {
    list,
    async enqueue(
      ownerId: string,
      kind: OutboxItem['kind'],
      payload: OutboxItem['payload'],
    ) {
      if (!ownerId) throw new Error('Hãy đăng nhập trước khi lưu bản nháp.');
      const id = newId();
      const data = { ...payload, clientRequestId: id, clientOwnerId: ownerId };
      let pinned: string | undefined;
      if (kind === 'submission') {
        const input = data as CreateSubmissionInput;
        if (!input.proofImageUrl) throw new Error('Bản nháp cần có ảnh rác.');
        if (
          !/^https?:\/\//i.test(input.proofImageUrl) &&
          !input.proofImageUrl.startsWith('/uploads/')
        ) {
          pinned = await files.pin(input.proofImageUrl, ownerId, id);
          input.proofImageUrl = pinned;
        }
      }
      const item: OutboxItem = {
        id,
        ownerId,
        kind,
        payload: data,
        state: 'queued',
        createdAt: new Date().toISOString(),
      };
      try {
        await serialize(async () => {
          const items = await read(ownerId);
          if (items.filter((i) => i.state !== 'sent').length >= 100)
            throw new Error('Đã có 100 bản nháp. Hãy gửi hoặc xóa bớt.');
          await storage.setItem(key(ownerId), JSON.stringify([item, ...items]));
        });
      } catch (error) {
        if (pinned) await files.remove(pinned);
        throw error;
      }
      return item;
    },
    async remove(owner: string, id: string) {
      await serialize(async () => {
        if (sendingId === id)
          throw new Error('Bản nháp đang gửi. Hãy đợi gửi xong.');
        const items = await read(owner);
        const item = items.find((i) => i.id === id);
        await storage.setItem(
          key(owner),
          JSON.stringify(items.filter((i) => i.id !== id)),
        );
        if (item?.kind === 'submission')
          await files.remove(
            (item.payload as CreateSubmissionInput).proofImageUrl || '',
          );
      });
    },
    retry(owner: string, id: string) {
      return update(owner, id, { state: 'queued', error: undefined });
    },
    flush(owner: string, activeOwner: () => string, transport: Transport) {
      if (flight) return flight;
      flight = (async () => {
        const items = (await list(owner))
          .filter((i) => i.state === 'queued')
          .reverse();
        for (const item of items) {
          if (activeOwner() !== owner) break;
          // Re-read after network waits and user actions before claiming this record.
          const latest = await serialize(async () => {
            const found = (await read(owner)).find(
              (i) => i.id === item.id && i.state === 'queued',
            );
            if (found) sendingId = found.id;
            return found;
          });
          if (!latest) continue;
          try {
            if (latest.kind === 'submission') {
              const input = latest.payload as CreateSubmissionInput;
              const uri = input.proofImageUrl || '';
              if (!/^https?:\/\//i.test(uri) && !uri.startsWith('/uploads/')) {
                const uploaded = await transport.upload(uri, owner);
                latest.payload = { ...input, proofImageUrl: uploaded };
                // Persist server image before creating the QR, including after app restarts.
                await update(owner, item.id, { payload: latest.payload });
                await files.remove(uri);
              }
            }
            if (activeOwner() !== owner) break;
            const result = await transport.send(latest);
            await update(owner, item.id, {
              state: 'sent',
              error: undefined,
              resultId: result.id,
              result: result.qrToken
                ? {
                    qrToken: result.qrToken,
                    expiredAt: result.expiredAt?.toISOString() || '',
                    status: result.status || '',
                  }
                : undefined,
            });
          } catch (error) {
            const status = Number((error as { status?: number }).status || 0);
            const blocked =
              status >= 400 &&
              status < 500 &&
              status !== 401 &&
              status !== 408 &&
              status !== 429;
            await update(owner, item.id, {
              state: blocked ? 'blocked' : 'queued',
              error: error instanceof Error ? error.message : String(error),
            });
            if (!blocked) break;
          } finally {
            sendingId = undefined;
          }
        }
      })().finally(() => {
        sendingId = undefined;
        flight = undefined;
      });
      return flight;
    },
  };
}
