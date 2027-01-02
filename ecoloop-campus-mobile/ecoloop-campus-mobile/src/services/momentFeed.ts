import { mergeMoments, Moment, MomentPage } from './moments';

type Mode = 'reload' | 'more';

export type MomentFeedState = {
  items: Moment[];
  /** Đã có danh sách ít nhất một lần; danh sách rỗng lúc này nghĩa là chưa ai đăng bài. */
  loaded: boolean;
  nextCursor?: string;
  busy?: Mode;
  error?: unknown;
  /** Lần tải nào bị lỗi, để nút Thử lại làm đúng việc đó. */
  failed?: Mode;
};

export type MomentFeed = ReturnType<typeof createMomentFeed>;

/** Danh sách bài của một mục, tải theo từng trang. Không phụ thuộc React để chạy thử được các tình huống mạng chậm. */
export function createMomentFeed(load: (before?: string) => Promise<MomentPage>) {
  let state: MomentFeedState = { items: [], loaded: false };
  let ticket = 0;
  let changedWhileReloading = false;
  const listeners = new Set<() => void>();

  const set = (next: MomentFeedState) => {
    state = next;
    listeners.forEach(listener => listener());
  };

  async function run(mode: Mode) {
    const own = ++ticket;
    changedWhileReloading = false;
    const { items, loaded, nextCursor } = state;
    set({ items, loaded, nextCursor, busy: mode });
    try {
      const page = await load(mode === 'more' ? nextCursor : undefined);
      // Đã có lần tải mới hơn: bỏ câu trả lời đến muộn.
      if (own !== ticket) return;
      if (mode === 'reload' && changedWhileReloading) {
        // Người dùng vừa thả tim, đăng hoặc xoá bài: câu trả lời này cũ hơn màn hình, nên đọc lại.
        void run('reload');
        return;
      }
      set({
        items: mode === 'more' ? mergeMoments(state.items, page.items) : page.items,
        loaded: true,
        nextCursor: page.nextCursor,
      });
    } catch (error) {
      if (own === ticket) set({ items: state.items, loaded: state.loaded, nextCursor: state.nextCursor, error, failed: mode });
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    reload: () => void run('reload'),
    /** Gọi khi cuộn gần hết danh sách. Sau một lần lỗi thì chờ người dùng bấm Thử lại, để không gọi máy chủ liên tục. */
    loadMore() {
      if (state.busy || state.failed || !state.nextCursor) return;
      void run('more');
    },
    retry: () => void run(state.failed ?? 'reload'),
    /** Sửa danh sách ngay trên máy. Khi chưa tải lần nào thì bỏ qua, vì lần tải đầu sẽ có đủ. */
    update(change: (items: Moment[]) => Moment[]) {
      changedWhileReloading = true;
      if (state.loaded) set({ ...state, items: change(state.items) });
    },
  };
}
