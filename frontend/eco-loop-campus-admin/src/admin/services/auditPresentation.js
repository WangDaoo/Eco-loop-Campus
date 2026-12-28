export const RESOURCE_LABELS = {
  users: "Tài khoản",
  waste_types: "Loại rác",
  point_rules: "Quy tắc điểm",
  recycling_submissions: "Lượt gửi rác",
  submission_appeals: "Khiếu nại lượt gửi",
  point_history: "Lịch sử điểm",
  missions: "Nhiệm vụ",
  rewards: "Quà tặng",
  reward_stock_movements: "Nhập xuất kho quà",
  reward_redemption_batches: "Đổi thưởng",
  feedback_messages: "Trao đổi phản hồi",
  duty_shifts: "Ca trực",
  collection_tasks: "Việc thu gom",
  bin_collections: "Lần thu gom",
  bin_collection_items: "Rác đã thu gom",
  bin_collection_submissions: "Lượt gửi đã thu gom",
  recycling_partners: "Đơn vị tái chế",
  recycling_batches: "Lô bàn giao",
  recycling_batch_items: "Rác trong lô bàn giao",
  campaigns: "Chiến dịch",
  campaign_memberships: "Người tham gia chiến dịch",
  campaign_funding: "Ngân sách chiến dịch",
  sponsors: "Nhà tài trợ",
  community_groups: "Nhóm cộng đồng",
  community_members: "Thành viên nhóm",
  community_messages: "Tin nhắn nhóm",
  impact_factors: "Hệ số tác động",
  iot_devices: "Cảm biến",
  model_versions: "Phiên bản mô hình AI",
  model_deployments: "Lần triển khai mô hình AI",
  model_runtime_state: "Mô hình AI đang chạy",
  risk_settings: "Ngưỡng bất thường",
  settings: "Cài đặt AI",
};

const ACTIONS = {
  INSERT: { label: "Tạo mới", tone: "is-create" },
  UPDATE: { label: "Cập nhật", tone: "is-update" },
  DELETE: { label: "Xóa", tone: "is-delete" },
};

const FIELD_LABELS = {
  id: "Mã",
  name: "Tên",
  title: "Tiêu đề",
  description: "Mô tả",
  email: "Email",
  role: "Vai trò",
  group: "Khoa",
  faculty_code: "Mã khoa",
  student_code: "Mã sinh viên",
  phone_number: "Số điện thoại",
  phone: "Số điện thoại",
  avatar_key: "Ảnh đại diện",
  avatar_url: "Đường dẫn ảnh đại diện",
  badges: "Huy hiệu",
  status: "Trạng thái",
  points: "Điểm",
  delta: "Số điểm thay đổi",
  reason: "Lý do",
  note: "Ghi chú",
  admin_note: "Ghi chú của quản trị",
  volunteer_note: "Ghi chú của tình nguyện viên",
  unit: "Đơn vị",
  quantity: "Số lượng khai báo",
  actual_quantity: "Số lượng thực tế",
  point_per_unit: "Điểm mỗi đơn vị",
  points_enabled: "Có tính điểm",
  recycle_method: "Cách tái chế",
  bin_group: "Nhóm thùng",
  bin_id: "Thùng rác",
  waste_type_id: "Loại rác",
  corrected_waste_type_id: "Loại rác đã sửa",
  target: "Mục tiêu",
  reward_points: "Điểm thưởng",
  event_type: "Hoạt động",
  action_label: "Chữ trên nút",
  category_id: "Mã nhóm quà",
  category_name: "Nhóm quà",
  cost_points: "Điểm cần đổi",
  stock: "Tồn kho",
  minimum_stock: "Mức tồn tối thiểu",
  stock_before: "Tồn kho trước",
  stock_after: "Tồn kho sau",
  reward_type: "Loại quà",
  user_id: "Người dùng",
  volunteer_id: "Tình nguyện viên",
  verified_by: "Người xác nhận",
  verified_at: "Thời điểm xác nhận",
  reviewed_by: "Người duyệt",
  reviewed_at: "Thời điểm duyệt",
  created_by: "Người tạo",
  created_at: "Thời điểm tạo",
  updated_at: "Thời điểm cập nhật",
  starts_at: "Bắt đầu",
  ends_at: "Kết thúc",
  checked_in_at: "Giờ vào ca",
  checked_out_at: "Giờ ra ca",
  contact_name: "Người liên hệ",
  threshold: "Ngưỡng tin cậy",
  enabled: "Đang bật",
  passwordChanged: "Đổi mật khẩu",
  duplicate_image_enabled: "Kiểm tra ảnh dùng lại",
  max_item_quantity: "Số món tối đa",
  max_kg_quantity: "Khối lượng tối đa (kg)",
  max_g_quantity: "Khối lượng tối đa (g)",
  max_submissions_per_hour: "Số lượt tối đa mỗi giờ",
  assigned_to: "Người phụ trách",
  task_id: "Phiếu công việc",
  task_type: "Loại công việc",
  due_at: "Hạn xử lý",
  started_at: "Thời điểm bắt đầu",
  completed_at: "Thời điểm hoàn tất",
  completion_note: "Kết quả công việc",
  collected_by: "Người thu gom",
  collected_at: "Thời điểm thu gom",
  collection_id: "Lần thu gom",
  collection_item_id: "Vật liệu đã thu gom",
  snapshot_complete: "Đã chốt số lượng",
  submission_id: "Lượt gửi rác",
  waste_type_name: "Loại rác",
  batch_id: "Lô bàn giao",
  partner_id: "Mã đơn vị nhận",
  partner_name: "Đơn vị nhận",
  dispatched_at: "Thời điểm giao",
  token_expires_at: "Hạn của liên kết xác nhận",
  received_at: "Thời điểm nhận",
  received_by: "Người nhận",
  receipt_note: "Ghi chú khi nhận",
  sent_quantity: "Số lượng giao",
  sent_weight_kg: "Khối lượng giao (kg)",
  received_quantity: "Số lượng thực nhận",
  received_weight_kg: "Khối lượng thực nhận (kg)",
  campaign_id: "Chiến dịch",
  sponsor_id: "Nhà tài trợ",
  contact: "Liên hệ",
  kind: "Loại",
  amount_vnd: "Số tiền (đ)",
  reference: "Số chứng từ",
  reference_id: "Mã tham chiếu",
  reference_type: "Loại tham chiếu",
  recorded_by: "Người ghi sổ",
  voided_at: "Thời điểm hủy",
  voided_by: "Người hủy",
  void_note: "Lý do hủy",
  joined_at: "Thời điểm tham gia",
  left_at: "Thời điểm rời đi",
  group_id: "Nhóm",
  parent_id: "Trả lời tin nhắn",
  message: "Nội dung",
  moderation_note: "Ghi chú kiểm duyệt",
  moderated_by: "Người kiểm duyệt",
  moderated_at: "Thời điểm kiểm duyệt",
  kg_co2_per_kg: "kg CO₂ trên mỗi kg",
  source_url: "Nguồn tham khảo",
  methodology: "Cách tính",
  effective_from: "Áp dụng từ",
  key_version: "Phiên bản khóa",
  last_sequence: "Số thứ tự bản tin cuối",
  last_recorded_at: "Lần đo cuối",
  last_seen_at: "Lần kết nối cuối",
  artifact_name: "Tệp model",
  sha256: "Mã kiểm tra tệp",
  class_keys: "Các lớp nhận diện",
  evaluation_note: "Căn cứ đánh giá",
  metrics: "Kết quả đánh giá",
  validated_at: "Thời điểm kiểm tra",
  version_id: "Phiên bản",
  deployment_id: "Lần triển khai",
  deployed_by: "Người triển khai",
  model_name: "Tên model",
  class_count: "Số lớp",
  prediction_id: "Lượt quét",
  corrected_class: "Lớp đã sửa",
  qr_token: "Mã QR",
  qr_signature: "Chữ ký QR",
  expired_at: "Hết hạn lúc",
  expires_at: "Hết hạn lúc",
  points_per_unit_snapshot: "Điểm mỗi đơn vị lúc gửi",
  risk_reasons: "Dấu hiệu bất thường",
  risk_reviewed_by: "Người kiểm tra bất thường",
  risk_review_note: "Ghi chú kiểm tra bất thường",
  admin_response: "Phản hồi của quản trị",
  point_adjustment: "Điểm điều chỉnh",
  class: "Lớp nhận diện",
  action: "Hoạt động",
  timestamp: "Thời điểm",
  source: "Nguồn",
  badge_key: "Huy hiệu",
  color: "Màu",
  reward_id: "Quà tặng",
  actor_id: "Người thực hiện",
  student_id: "Sinh viên",
  total_cost_points: "Tổng điểm đổi",
  scanned_by: "Người quét",
  scanned_at: "Thời điểm quét",
  confirmed_by: "Người xác nhận",
  confirmed_source: "Nơi xác nhận",
  fulfilled_at: "Thời điểm trao quà",
  feedback_id: "Phản hồi",
  author_id: "Người gửi",
  author_role: "Vai trò người gửi",
  filter_waste_type_id: "Chỉ tính loại rác",
  label: "Tên quy tắc",
};

// Giá trị lưu bằng mã trong cơ sở dữ liệu, kèm cách gọi trên giao diện.
const CODED_FIELDS = new Set([
  "status", "role", "author_role", "task_type", "kind", "reward_type", "source", "confirmed_source",
]);

const VALUE_LABELS = {
  active: "Đang hoạt động",
  inactive: "Ngừng dùng",
  locked: "Đã khóa",
  pending: "Chờ duyệt",
  approved: "Đã duyệt",
  accepted: "Đã chấp nhận",
  rejected: "Đã từ chối",
  open: "Đang mở",
  closed: "Đã đóng",
  archived: "Đã lưu trữ",
  revoked: "Đã thu hồi",
  published: "Đã đăng",
  hidden: "Đã ẩn",
  scheduled: "Đã phân công",
  checked_in: "Đang trực",
  in_progress: "Đang thực hiện",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  draft: "Bản nháp",
  dispatched: "Đã giao",
  received: "Đã nhận",
  fulfilled: "Đã trao",
  expired: "Hết hạn",
  created: "Chờ tình nguyện viên",
  qr_scanned: "Đã quét mã QR",
  point_confirmed: "Đã cộng điểm",
  pending_review: "Chờ admin kiểm tra",
  student: "Sinh viên",
  teacher: "Giáo viên",
  volunteer: "Tình nguyện viên",
  admin: "Admin",
  collection: "Thu gom",
  maintenance: "Bảo trì",
  pledge: "Cam kết",
  receipt: "Đã nhận tiền",
  expense: "Chi",
  physical: "Hiện vật",
  badge: "Huy hiệu",
  title: "Danh hiệu",
  upload: "Tải ảnh",
  camera: "Camera",
  mobile: "Ứng dụng",
};

// Các trường luôn đổi theo mỗi lần ghi, không nói lên điều gì cho người đọc.
const NOISE_FIELDS = new Set(["updated_at"]);

const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

export function formatAuditTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : dateTime.format(date);
}

export function auditAction(action) {
  return ACTIONS[String(action || "").toUpperCase()] || { label: action || "—", tone: "is-other" };
}

export function resourceLabel(resource) {
  return RESOURCE_LABELS[resource] || resource || "—";
}

export function fieldLabel(field) {
  return FIELD_LABELS[field] || field;
}

// Những bản ghi không có tên riêng: ghép tên từ dữ liệu người đọc nhận ra được.
const OBJECT_NAMES = {
  recycling_submissions: ({ qr_token: token }) => (/-\d{6}$/.test(token || "") ? `Mã đối chiếu ${token.slice(-6)}` : ""),
  reward_redemption_batches: ({ total_cost_points: points }) => (points ? `Mã đổi thưởng ${formatNumber(points)} điểm` : ""),
  point_history: ({ points }) => (Number.isFinite(points) ? `${points > 0 ? "Cộng" : "Trừ"} ${formatNumber(Math.abs(points))} điểm` : ""),
  campaign_funding: ({ kind, amount_vnd: amount }) => (amount ? `${VALUE_LABELS[kind] || "Khoản"} ${formatNumber(amount)} đ` : ""),
  collection_tasks: ({ task_type: type }) => VALUE_LABELS[type] || "",
};

function formatNumber(value) {
  return Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 });
}

/** Tên dễ đọc của đối tượng bị thay đổi, nếu bản ghi có. */
export function auditObjectName(row) {
  const data = { ...(row?.beforeData || {}), ...(row?.afterData || {}) };
  return data.name || data.title || data.partner_name || data.waste_type_name || data.contact_name || data.label
    || data.model_name || OBJECT_NAMES[row?.resource]?.(data) || "";
}

/** Mã dài rút còn 8 ký tự đầu; mã đầy đủ nằm trong hộp chi tiết. */
export function shortId(value) {
  const text = String(value ?? "");
  return text.match(UUID)?.[1] || text.match(TESTER_SCAN_ID)?.[1] || text;
}

function isBlank(value) {
  return value === null || value === undefined || value === "" || (Array.isArray(value) && value.length === 0);
}

// Mã lượt quét do máy chủ cấp có thêm tiền tố "pred-".
// Lượt thử từ trang Kiểm thử AI có dạng "scan-<thời điểm>-<mã ngẫu nhiên>".
const TESTER_SCAN_ID = /^scan-\d+-([0-9a-z]{8})[0-9a-z]*$/i;
const UUID = /^(?:pred-)?([0-9a-f]{8})-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function formatAuditValue(value, field = "") {
  if (isBlank(value)) return "—";
  if (CODED_FIELDS.has(field)) return VALUE_LABELS[String(value).toLowerCase()] || String(value);
  if (typeof value === "number") return value.toLocaleString("vi-VN", { maximumFractionDigits: 6 });
  if (typeof value === "string" && UUID.test(value)) return shortId(value);
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (Array.isArray(value) && value.every((item) => typeof item !== "object")) return value.join(", ");
  if (typeof value === "object") return JSON.stringify(value);
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value)) return formatAuditTime(value);
  return String(value);
}

/**
 * Các trường đáng xem của một dòng nhật ký.
 * Cập nhật: chỉ trường khác nhau. Tạo mới / xóa: chỉ trường có giá trị.
 */
export function auditChanges(row) {
  const before = row?.beforeData || {};
  const after = row?.afterData || {};
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((field) => !NOISE_FIELDS.has(field))
    .filter((field) => !(isBlank(before[field]) && isBlank(after[field])))
    .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
    .map((field) => ({ field, before: before[field], after: after[field] }));
}
