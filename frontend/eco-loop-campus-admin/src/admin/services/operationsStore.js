import { requestBackend } from "./supabaseStore";

const messages = {
  BIN_NOT_FOUND: "Trạm không tồn tại. Hãy tải lại danh sách.",
  INVALID_PARTNER: "Đơn vị tiếp nhận không tồn tại hoặc đang tạm ngừng.",
  OPERATION_NOT_FOUND: "Không tìm thấy ca trực, công việc hoặc lô bàn giao.",
  OPERATION_FORBIDDEN: "Bạn không có quyền cập nhật công việc này.",
  DUPLICATE_COLLECTION_ITEM: "Một vật liệu đã được chọn nhiều lần trong cùng lô.",
  SHIFT_OVERLAP: "Tình nguyện viên đã được phân công trong khoảng giờ này.",
  SHIFT_OUTSIDE_WINDOW: "Ca chưa bắt đầu hoặc đã kết thúc.",
  SHIFT_ALREADY_ENDED: "Ca trực này đã kết thúc. Hãy chọn thời gian kết thúc ở tương lai.",
  SHIFT_PENDING_SUBMISSIONS: "Cần xử lý các QR đã nhận trước khi kết thúc ca.",
  INVALID_OPERATION_STATUS: "Trạng thái đã thay đổi. Hãy tải lại dữ liệu.",
  INVALID_OPERATION_TIME: "Kiểm tra giờ bắt đầu, kết thúc và hạn xử lý.",
  INVALID_OPERATION_INPUT: "Hãy kiểm tra các thông tin bắt buộc.",
  INVALID_OPERATION_ASSIGNEE:
    "Người được phân công cần là tình nguyện viên hoặc quản trị viên đang hoạt động.",
  INVALID_OPERATION_QUANTITY:
    "Số lượng và khối lượng phải hợp lệ. Khối lượng giao cần lớn hơn 0.",
  COLLECTION_ALREADY_ALLOCATED:
    "Vật liệu đã được đưa vào lô khác. Hãy tải lại danh sách.",
  HANDOVER_LINK_INVALID:
    "Liên kết đã hết hạn, được thay thế hoặc lô đã được xác nhận. Hãy liên hệ đầu mối của trường nếu cần kiểm tra.",
  RECEIPT_DISCREPANCY_NOTE_REQUIRED:
    "Hãy ghi rõ lý do chênh lệch số lượng hoặc khối lượng.",
  INVALID_RECEIPT_ITEMS:
    "Danh sách vật liệu chưa đầy đủ. Hãy tải lại lô bàn giao.",
};

async function operation(path, options) {
  try {
    return await requestBackend(path, options);
  } catch (error) {
    throw new Error(messages[error.message] || error.message);
  }
}

export function loadOperations() {
  return operation("/api/admin/operations");
}

export function saveOperation(resource, body) {
  return operation(`/api/admin/operations/${resource}`, {
    method: "POST",
    body,
  });
}

export function transitionOperation(resource, id, action, note = "") {
  return operation(
    `/api/admin/operations/${resource}/${encodeURIComponent(id)}/${action}`,
    { method: "POST", body: { note } },
  );
}

export function loadPartnerHandover(token) {
  return operation("/api/partner/handovers", {
    publicRequest: true,
    headers: { "X-Handover-Token": token },
  });
}

export function confirmPartnerHandover(token, body) {
  return operation("/api/partner/handovers", {
    method: "POST",
    publicRequest: true,
    headers: { "X-Handover-Token": token },
    body,
  });
}
