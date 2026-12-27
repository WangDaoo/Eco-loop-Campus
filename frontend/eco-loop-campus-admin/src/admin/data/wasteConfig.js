export const LOCAL_PREDICTIONS_KEY = "smartWastePredictions";
export const POINT_RULES_KEY = "ecoGuardianPointRules";
export const POINT_HISTORY_KEY = "ecoGuardianPointHistory";
export const REWARDS_KEY = "ecoGuardianRewards";
export const REWARD_REDEMPTIONS_KEY = "ecoGuardianRewardRedemptions";
export const USERS_KEY = "ecoGuardianUsers";
export const BINS_KEY = "ecoGuardianBins";
export const FEEDBACK_KEY = "ecoGuardianFeedback";
export const MODEL_THRESHOLD_KEY = "ecoGuardianModelThreshold";
export const AVATAR_PRESETS_KEY = "ecoGuardianAvatarPresets";

export const BIN_GROUPS = [
  { id: "organic", label: "Hữu cơ", color: "#2ca87f" },
  { id: "recycle", label: "Tái chế", color: "#4680ff" },
  { id: "hazard", label: "Pin / nguy hại", color: "#e58a00" },
  { id: "remain", label: "Còn lại", color: "#6b7280" },
];

export const WASTE_CLASSES = [
  { key: "battery", label: "Pin", binGroup: "Pin / nguy hại" },
  { key: "biological", label: "Rác hữu cơ", binGroup: "Hữu cơ" },
  { key: "cardboard", label: "Bìa carton", binGroup: "Tái chế" },
  { key: "clothes", label: "Quần áo", binGroup: "Còn lại" },
  { key: "glass", label: "Thủy tinh", binGroup: "Tái chế" },
  { key: "metal", label: "Kim loại", binGroup: "Tái chế" },
  { key: "paper", label: "Giấy", binGroup: "Tái chế" },
  { key: "plastic", label: "Nhựa", binGroup: "Tái chế" },
  { key: "shoes", label: "Giày dép", binGroup: "Còn lại" },
  { key: "trash", label: "Rác còn lại", binGroup: "Còn lại" },
];

export const DEFAULT_POINT_RULES = [
  {
    id: "POINT_RULE_BATTERY",
    label: "Pin",
    classKeys: ["battery"],
    binGroup: "Pin / nguy hại",
    points: 8,
    enabled: true,
  },
  {
    id: "POINT_RULE_BIOLOGICAL",
    label: "Rác hữu cơ",
    classKeys: ["biological"],
    binGroup: "Hữu cơ",
    points: 3,
    enabled: true,
  },
  {
    id: "POINT_RULE_CARDBOARD",
    label: "Bìa carton",
    classKeys: ["cardboard"],
    binGroup: "Tái chế",
    points: 5,
    enabled: true,
  },
  {
    id: "POINT_RULE_CLOTHES",
    label: "Quần áo",
    classKeys: ["clothes"],
    binGroup: "Còn lại",
    points: 0,
    enabled: false,
  },
  {
    id: "POINT_RULE_GLASS",
    label: "Thủy tinh",
    classKeys: ["glass"],
    binGroup: "Tái chế",
    points: 5,
    enabled: true,
  },
  {
    id: "POINT_RULE_METAL",
    label: "Kim loại",
    classKeys: ["metal"],
    binGroup: "Tái chế",
    points: 5,
    enabled: true,
  },
  {
    id: "POINT_RULE_PAPER",
    label: "Giấy",
    classKeys: ["paper"],
    binGroup: "Tái chế",
    points: 5,
    enabled: true,
  },
  {
    id: "POINT_RULE_PLASTIC",
    label: "Nhựa",
    classKeys: ["plastic"],
    binGroup: "Tái chế",
    points: 5,
    enabled: true,
  },
  {
    id: "POINT_RULE_SHOES",
    label: "Giày dép",
    classKeys: ["shoes"],
    binGroup: "Còn lại",
    points: 0,
    enabled: false,
  },
  {
    id: "POINT_RULE_TRASH",
    label: "Rác còn lại",
    classKeys: ["trash"],
    binGroup: "Còn lại",
    points: 0,
    enabled: false,
  },
];

export const STATUS_LABELS = {
  pending: "Cần duyệt",
  approved: "Đã duyệt",
  fulfilled: "Hoàn tất",
  expired: "Hết hạn",
  cancelled: "Đã hủy",
  rejected: "Từ chối",
  active: "Hoạt động",
  full: "Đầy",
  maintenance: "Bảo trì",
  locked: "Đã khóa",
  read: "Đã đọc",
  unread: "Chưa đọc",
  in_progress: "Đang xử lý",
  resolved: "Đã xử lý",
};

const FALLBACK_GROUP = "Còn lại";

// Trạm và ứng dụng di động ghi nhóm chi tiết ("Giấy", "Lon kim loại"); trang quản trị gộp về 4 nhóm thùng.
const GROUP_ALIASES = {
  "Hữu cơ": ["rác hữu cơ", "thực phẩm", "organic"],
  "Tái chế": ["nhựa", "chai nhựa", "giấy", "carton", "giấy / carton", "bìa carton", "kim loại", "lon kim loại", "thủy tinh", "thuỷ tinh", "recycle", "recyclable"],
  "Pin / nguy hại": ["pin", "điện tử", "rác điện tử", "nguy hại", "rác nguy hại", "hazard"],
  "Còn lại": ["không tái chế", "khác", "rác khác", "rác còn lại", "vải", "quần áo", "remain"],
};

const labelCode = value => (typeof value === "string" ? value.trim().normalize("NFC").toLocaleLowerCase("vi-VN") : "");

const GROUP_BY_LABEL = new Map([
  ...WASTE_CLASSES.flatMap(item => [[item.key, item.binGroup], [labelCode(item.label), item.binGroup]]),
  ...Object.entries(GROUP_ALIASES).flatMap(([group, aliases]) => [[labelCode(group), group], ...aliases.map(alias => [labelCode(alias), group])]),
]);

export function getWasteClass(classKey) {
  const original = typeof classKey === "string" ? classKey.trim() : "";
  const normalizedKey = original.toLowerCase();
  return WASTE_CLASSES.find(item => item.key === normalizedKey) || {
    key: normalizedKey || "unknown",
    label: original || "Không rõ",
    binGroup: GROUP_BY_LABEL.get(labelCode(original)) || FALLBACK_GROUP,
  };
}

/** Nhóm thùng chuẩn của một nhãn bất kỳ, hoặc null khi nhãn không thuộc nhóm nào. */
export function resolveBinGroup(value) {
  return GROUP_BY_LABEL.get(labelCode(value)) || null;
}

/** Nhóm thùng chuẩn của một lượt quét: ưu tiên nhóm đã lưu, sau đó suy từ loại rác. */
export function getPredictionGroup(prediction) {
  return resolveBinGroup(prediction?.binGroup) || resolveBinGroup(prediction?.class) || FALLBACK_GROUP;
}

export function getWasteLabel(classKey) {
  return getWasteClass(classKey).label;
}

export function getBinGroup(classKey) {
  return getWasteClass(classKey).binGroup;
}

export function getGroupColor(groupLabel) {
  const groupName = resolveBinGroup(groupLabel) || FALLBACK_GROUP;
  return BIN_GROUPS.find(group => group.label === groupName).color;
}

function normalizeConfidence(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.min(1, parsed));
}

function normalizeStatus(value, fallback = "pending") {
  return typeof value === "string" && value.trim() ? value.trim().toLowerCase() : fallback;
}

function normalizeImageUrl(value) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

export function normalizePrediction(record) {
  const rawClass = typeof record.class === "string" ? record.class : typeof record.className === "string" ? record.className : "trash";
  const trimmedClass = rawClass.trim() || "trash";
  const isKnownClass = WASTE_CLASSES.some(item => item.key === trimmedClass.toLowerCase());
  const classKey = isKnownClass ? trimmedClass.toLowerCase() : trimmedClass;
  const confidence = normalizeConfidence(record.confidence);

  return {
    id: record.id || `scan-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    class: classKey,
    confidence,
    source: record.source || "upload",
    timestamp: record.timestamp || new Date().toISOString(),
    binGroup: record.binGroup || getBinGroup(classKey),
    status: normalizeStatus(record.status),
    userId: record.userId ?? null,
    binId: record.binId ?? null,
    imageName: record.imageName || record.fileName || "Ảnh kiểm thử",
    imageUrl: normalizeImageUrl(record.imageUrl || record.image_url),
    thumbnailUrl: normalizeImageUrl(record.thumbnailUrl || record.thumbnail_url),
    reviewedBy: record.reviewedBy || record.reviewed_by || "",
    reviewedAt: record.reviewedAt || record.reviewed_at || "",
    verifiedBy: record.verifiedBy || record.verified_by || "",
    verifiedAt: record.verifiedAt || record.verified_at || "",
    reviewerName: record.reviewerName || record.reviewer_name || "",
    reviewerGroup: record.reviewerGroup || record.reviewer_group || "",
  };
}
