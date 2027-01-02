import { buildBackendAssetUrl } from './backendAvatarService';
import { formatDate } from './dateLabels';

export type MomentStatus = 'published' | 'held' | 'hidden';

export type MomentAuthor = {
  id: string;
  name: string;
  group: string;
  role: string;
  avatarUrl?: string;
};

export type Moment = {
  id: string;
  caption: string;
  imageUrl?: string;
  imageWidth: number;
  imageHeight: number;
  /** held: tự ẩn vì nhiều người báo cáo. hidden: quản trị viên ẩn. Chỉ người đăng thấy hai loại này. */
  status: MomentStatus;
  moderationNote: string;
  createdAt: Date;
  author: MomentAuthor;
  likeCount: number;
  liked: boolean;
  mine: boolean;
};

export type MomentPage = { items: Moment[]; nextCursor?: string };

export type MomentReportReason = 'inappropriate' | 'privacy' | 'harassment' | 'spam' | 'other';

/** Bằng giới hạn ở backend/moments.py. */
export const MOMENT_CAPTION_LIMIT = 500;
export const MOMENT_MAX_PX = 1280;

export const MOMENT_REPORT_REASONS: ReadonlyArray<{ id: MomentReportReason; label: string }> = [
  { id: 'inappropriate', label: 'Không phù hợp' },
  { id: 'privacy', label: 'Lộ thông tin riêng' },
  { id: 'harassment', label: 'Xúc phạm, quấy rối' },
  { id: 'spam', label: 'Quảng cáo, tin rác' },
  { id: 'other', label: 'Lý do khác' },
];

type Row = Record<string, any>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const count = (value: unknown) => Math.max(0, Math.trunc(Number(value)) || 0);

export function normalizeMomentAuthor(row: Row | null | undefined, baseUrl: string): MomentAuthor {
  return {
    id: text(row?.id),
    name: text(row?.name) || 'Thành viên Eco-loop',
    group: text(row?.group),
    role: text(row?.role),
    avatarUrl: buildBackendAssetUrl(row?.avatarUrl, baseUrl),
  };
}

export function normalizeMoment(row: Row, baseUrl: string): Moment {
  return {
    id: text(row.id),
    caption: text(row.caption),
    imageUrl: buildBackendAssetUrl(row.imageUrl, baseUrl),
    imageWidth: count(row.imageWidth),
    imageHeight: count(row.imageHeight),
    status: row.status === 'held' || row.status === 'hidden' ? row.status : 'published',
    moderationNote: text(row.moderationNote),
    createdAt: new Date(row.createdAt),
    author: normalizeMomentAuthor(row.author, baseUrl),
    likeCount: count(row.likeCount),
    liked: Boolean(row.liked),
    mine: Boolean(row.mine),
  };
}

/** Ghép trang tiếp theo vào danh sách. Bài có ở cả hai thì giữ chỗ cũ và lấy bản mới. */
export function mergeMoments(current: Moment[], next: Moment[]) {
  const fresh = new Map(next.map(item => [item.id, item]));
  const known = new Set(current.map(item => item.id));
  return [...current.map(item => fresh.get(item.id) ?? item), ...next.filter(item => !known.has(item.id))];
}

export function withLike(moment: Moment, liked: boolean): Moment {
  if (moment.liked === liked) return moment;
  return { ...moment, liked, likeCount: Math.max(0, moment.likeCount + (liked ? 1 : -1)) };
}

/** Tỉ lệ khung ảnh trong bảng tin. Ảnh quá cao hoặc quá dài được cắt bớt để không chiếm cả màn hình. */
export function momentFrameRatio(width: number, height: number) {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(1.9, Math.max(0.8, width / height));
}

/** Thu nhỏ trên máy trước khi gửi. Rỗng khi ảnh đã đủ nhỏ, vì phóng to chỉ làm mờ ảnh. */
export function momentResizeActions(width: number, height: number): Array<{ resize: { width: number } | { height: number } }> {
  if (Math.max(width, height) <= MOMENT_MAX_PX) return [];
  return [{ resize: width > height ? { width: MOMENT_MAX_PX } : { height: MOMENT_MAX_PX } }];
}

export function momentTimeLabel(createdAt: Date, now = new Date()) {
  const minutes = Math.floor((now.getTime() - createdAt.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return '';
  // Đồng hồ điện thoại có thể chạy chậm hơn máy chủ.
  if (minutes < 1) return 'Vừa xong';
  if (minutes < 60) return `${minutes} phút trước`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} giờ trước`;
  const days = Math.floor(hours / 24);
  return days < 7 ? `${days} ngày trước` : formatDate(createdAt);
}

export function describeMomentAuthor({ role, group }: Pick<MomentAuthor, 'role' | 'group'>) {
  if (role === 'admin') return 'Quản trị viên';
  if (role === 'volunteer') return 'Tình nguyện viên';
  return group || 'Sinh viên';
}

/** Lý do bài của mình không hiện với người khác; undefined khi bài đang hiện. */
export function momentStatusNote({ status, moderationNote }: Pick<Moment, 'status' | 'moderationNote'>) {
  if (status === 'held') {
    return { title: 'Đang chờ xem xét', message: 'Bài tạm ẩn vì có nhiều người báo cáo. Quản trị viên sẽ xem lại.' };
  }
  if (status === 'hidden') {
    return {
      title: 'Bài đã bị ẩn',
      message: moderationNote ? `Lý do: ${moderationNote}` : 'Chỉ bạn và quản trị viên còn thấy bài này.',
    };
  }
  return undefined;
}

/** Máy chủ dùng mã này để nhận ra lần gửi lại của cùng một bài, tránh đăng hai lần khi mạng chập chờn. */
export function newMomentRequestId() {
  const part = () => Math.random().toString(36).slice(2).padEnd(8, '0');
  return `moment-${Date.now()}-${part()}-${part()}`;
}

/** Máy chủ cũ không có đường dẫn này nên trả 404 chung. Bài đã bị xoá thì trả 404 kèm mã MOMENT_… */
export function isMomentsUnsupported(error: unknown) {
  const { status, code } = (error ?? {}) as { status?: number; code?: string };
  return status === 404 && !String(code ?? '').startsWith('MOMENT_');
}
