import { buildBackendAssetUrl } from "./backendAvatarStore";
import { requestBackend } from "./supabaseStore";

const messages = {
  MOMENT_NOT_FOUND: "Bài này không còn nữa. Có thể người đăng đã xoá. Hãy tải lại danh sách.",
  MOMENT_REASON_REQUIRED: "Hãy ghi lý do, từ 3 đến 500 ký tự.",
  INVALID_MOMENT_CURSOR: "Danh sách đã thay đổi. Hãy tải lại.",
  INVALID_MOMENT_STATUS: "Trạng thái bài không hợp lệ. Hãy tải lại trang.",
  "Not Found": "Máy chủ đang chạy bản cũ, chưa có Khoảnh khắc. Hãy cập nhật máy chủ rồi thử lại.",
};

export const MOMENT_REASON_MIN = 3;
export const MOMENT_REASON_MAX = 500;

/** Trùng với danh sách lý do trong app. */
export const MOMENT_REPORT_REASONS = {
  inappropriate: "Không phù hợp",
  privacy: "Lộ thông tin riêng",
  spam: "Quảng cáo, tin rác",
  harassment: "Xúc phạm, quấy rối",
  other: "Lý do khác",
};

async function request(path, options) {
  try {
    return await requestBackend(`/api/admin/moments${path}`, options);
  } catch (error) {
    throw new Error(messages[error.message] || error.message);
  }
}

export async function listMoments(status, before = "") {
  const query = new URLSearchParams({ status, ...(before ? { before } : {}) });
  const { items, nextCursor, counts } = await request(`?${query}`);
  return {
    nextCursor,
    counts,
    items: items.map(item => ({
      ...item,
      imageUrl: buildBackendAssetUrl(item.imageUrl),
      author: { ...item.author, avatarUrl: buildBackendAssetUrl(item.author.avatarUrl) },
    })),
  };
}

export function moderateMoment(id, status, note = "") {
  return request(`/${id}/moderate`, { method: "POST", body: { status, note } });
}

/** Xoá hẳn bài và ảnh, không lấy lại được. */
export function removeMoment(id, note) {
  return request(`/${id}/remove`, { method: "POST", body: { note } });
}
