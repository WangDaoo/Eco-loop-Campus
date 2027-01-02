import {
  Moment,
  MomentAuthor,
  MomentPage,
  MomentReportReason,
  normalizeMoment,
  normalizeMomentAuthor,
} from './moments';

type Row = Record<string, any>;
type RequestLike = (path: string, init?: any) => Promise<Row>;

export type MomentsApi = {
  load(options?: { before?: string; mine?: boolean }): Promise<MomentPage>;
  publish(input: { imageUri: string; caption: string; clientRequestId: string }): Promise<Moment>;
  remove(id: string): Promise<void>;
  setLike(id: string, liked: boolean): Promise<{ liked: boolean; likeCount: number }>;
  report(id: string, reason: MomentReportReason, note: string): Promise<void>;
  loadMuted(): Promise<MomentAuthor[]>;
  setMuted(personId: string, muted: boolean): Promise<void>;
};

const ROOT = '/api/mobile/moments';
const RELOAD = 'Danh sách đã thay đổi. Hãy kéo xuống để tải lại.';

export const MOMENT_ERROR_MESSAGES: Record<string, string> = {
  INVALID_MOMENT: 'Nội dung có ký tự không hợp lệ. Hãy viết lại.',
  MOMENT_CAPTION_TOO_LONG: 'Nội dung dài quá 500 ký tự. Hãy rút ngắn.',
  INVALID_CLIENT_REQUEST: 'Không gửi được bài. Hãy đóng bảng đăng bài rồi mở lại.',
  INVALID_MOMENT_IMAGE: 'Ảnh không mở được. Hãy chọn ảnh JPEG, PNG hoặc WEBP khác.',
  MOMENT_IMAGE_TOO_LARGE: 'Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.',
  MOMENT_DAILY_LIMIT: 'Bạn đã đăng đủ 10 bài hôm nay. Mai bạn đăng tiếp nhé.',
  INVALID_MOMENT_CURSOR: RELOAD,
  INVALID_MOMENT_REASON: 'Hãy chọn một lý do báo cáo.',
  MOMENT_REPORT_OWN: 'Đây là bài của bạn. Bạn có thể xoá bài thay vì báo cáo.',
  MOMENT_MUTE_SELF: 'Bạn không thể ẩn bài của chính mình.',
  MOMENT_NOT_YOURS: 'Bạn chỉ xoá được bài của mình.',
  MOMENT_NOT_FOUND: 'Bài này không còn nữa.',
  MOMENT_PERSON_NOT_FOUND: 'Không tìm thấy người này.',
  PROFILE_INCOMPLETE: 'Hãy điền đủ hồ sơ cá nhân trước khi dùng mục này.',
};

/** Các lệnh của trang Khoảnh khắc. request là hàm gọi máy chủ chung của app, đã lo phiên đăng nhập và lỗi mạng. */
export function createMomentsApi(request: RequestLike, baseUrl: string): MomentsApi {
  const post = (id: string) => `${ROOT}/${encodeURIComponent(id)}`;

  return {
    async load({ before, mine } = {}) {
      const query = [before && `before=${encodeURIComponent(before)}`, mine && 'mine=true'].filter(Boolean).join('&');
      const page = await request(query ? `${ROOT}?${query}` : ROOT);
      const items = Array.isArray(page.items) ? page.items : [];
      return { items: items.map(item => normalizeMoment(item, baseUrl)), nextCursor: page.nextCursor || undefined };
    },

    async publish({ imageUri, caption, clientRequestId }) {
      const body = new FormData();
      body.append('caption', caption.trim());
      body.append('clientRequestId', clientRequestId);
      body.append('file', { uri: imageUri, name: 'khoanh-khac.jpg', type: 'image/jpeg' } as any);
      const payload = await request(ROOT, { method: 'POST', body });
      return normalizeMoment(payload.moment ?? {}, baseUrl);
    },

    async remove(id) {
      await request(post(id), { method: 'DELETE' });
    },

    async setLike(id, liked) {
      const payload = await request(`${post(id)}/like`, { method: liked ? 'PUT' : 'DELETE' });
      return { liked: Boolean(payload.liked), likeCount: Math.max(0, Number(payload.likeCount) || 0) };
    },

    async report(id, reason, note) {
      await request(`${post(id)}/report`, { method: 'POST', body: { reason, note: note.trim() } });
    },

    async loadMuted() {
      const payload = await request(`${ROOT}/mutes`);
      const people = Array.isArray(payload.people) ? payload.people : [];
      return people.map(person => normalizeMomentAuthor(person, baseUrl));
    },

    async setMuted(personId, muted) {
      await request(`${ROOT}/mutes/${encodeURIComponent(personId)}`, { method: muted ? 'PUT' : 'DELETE' });
    },
  };
}
