import { SubmissionStatus, WasteType } from '../types';

export type SubmissionStatusTone = 'success' | 'warning' | 'danger' | 'info' | 'muted';

export function getSubmissionStatusLabel(status: SubmissionStatus) {
  switch (status) {
    case 'CREATED':
      return 'Chờ tình nguyện viên';
    case 'QR_SCANNED':
      return 'Đã quét QR';
    case 'ACCEPTED':
      return 'Đã tiếp nhận';
    case 'REJECTED':
      return 'Từ chối';
    case 'PENDING_REVIEW':
      return 'Chờ kiểm tra';
    case 'POINT_PENDING':
      return 'Chờ cộng điểm';
    case 'POINT_CONFIRMED':
      return 'Đã cộng điểm';
    case 'EXPIRED':
      return 'Hết hạn';
    case 'LOCKED':
      return 'Đã khóa';
    default:
      return 'Chưa rõ';
  }
}

/** Nhãn cho tình nguyện viên: người đang chờ chính là họ, nên nói lượt đã quét hay chưa. */
export function getVolunteerSubmissionStatusLabel(status: SubmissionStatus) {
  return status === 'CREATED' ? 'Chưa quét' : getSubmissionStatusLabel(status);
}

export function getSubmissionStatusTone(status: SubmissionStatus): SubmissionStatusTone {
  switch (status) {
    case 'POINT_CONFIRMED':
    case 'ACCEPTED':
      return 'success';
    case 'QR_SCANNED':
    case 'POINT_PENDING':
      return 'info';
    case 'REJECTED':
    case 'EXPIRED':
    case 'LOCKED':
      return 'danger';
    case 'PENDING_REVIEW':
    case 'CREATED':
    default:
      return 'warning';
  }
}

const riskReasonLabels: Record<string, string> = {
  DUPLICATE_IMAGE: 'ảnh đã dùng cho lượt khác',
  QUANTITY_LIMIT: 'số lượng vượt ngưỡng',
  FREQUENCY_LIMIT: 'gửi quá thường xuyên'
};

/** Lý do hệ thống giữ lượt gửi lại để kiểm tra, viết thành một câu. */
export function getRiskReasonText(reasons: string[] | undefined) {
  const text = (reasons ?? []).map(reason => riskReasonLabels[reason] ?? 'dấu hiệu bất thường');
  const unique = Array.from(new Set(text)).join(', ');
  return unique ? `${unique.charAt(0).toUpperCase()}${unique.slice(1)}.` : '';
}

export function isSubmissionQrActive(status: SubmissionStatus) {
  return status === 'CREATED' || status === 'QR_SCANNED';
}

const legacyWasteTypeAliases: Record<string, string> = {
  'plastic-bottle': 'plastic-pet',
  'pet-bottle': 'plastic-bottle',
  'aluminum-can': 'metal-can',
  'metal-can-small': 'metal-can'
};

const canonicalWasteTypeNames: Record<string, string> = {
  'plastic-bottle': 'Chai nhựa',
  'plastic-pet': 'Nhựa PET',
  paper: 'Giấy sạch',
  cardboard: 'Bìa carton',
  'metal-can': 'Lon kim loại',
  metal: 'Kim loại',
  organic: 'Rác hữu cơ',
  biological: 'Rác hữu cơ',
  hazardous: 'Pin / rác nguy hại',
  battery: 'Pin / rác nguy hại',
  glass: 'Thủy tinh',
  clothes: 'Quần áo / vải',
  shoes: 'Giày dép',
  trash: 'Rác còn lại'
};

const unaccentedWasteNameAliases: Record<string, string> = {
  'chai nhua': 'Chai nhựa',
  'giay sach': 'Giấy sạch',
  'bia carton': 'Bìa carton',
  'lon kim loai': 'Lon kim loại',
  'kim loai': 'Kim loại',
  'rac huu co': 'Rác hữu cơ',
  'pin nguy hai': 'Pin / rác nguy hại',
  'pin/nguy hai nho': 'Pin / rác nguy hại',
  'thuy tinh': 'Thủy tinh',
  'quan ao vai': 'Quần áo / vải',
  'giay dep': 'Giày dép',
  'rac con lai': 'Rác còn lại'
};

function searchable(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^a-zA-Z0-9/ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

// The catalogue decides the name, so a type renamed in the admin site reads the same here.
// Only old rows stored without Vietnamese accents are corrected.
function displayNameForWasteType(wasteType: WasteType) {
  const name = wasteType.name.trim();
  if (/[^\x00-\x7F]/.test(name)) return name;
  return unaccentedWasteNameAliases[searchable(name)] ?? (name || canonicalWasteTypeNames[wasteType.id.trim().toLowerCase()] || wasteType.id);
}

export function getWasteUnitDisplayLabel(unit: WasteType['unit']) {
  return unit === 'item' ? 'cái' : unit;
}

export function getWasteTypeDisplayName(wasteTypes: WasteType[], wasteTypeId: string) {
  const normalizedId = wasteTypeId.trim().toLowerCase();
  const directMatch = wasteTypes.find(item => item.id.toLowerCase() === normalizedId);
  if (directMatch) return displayNameForWasteType(directMatch);

  const aliasId = legacyWasteTypeAliases[normalizedId];
  const aliasMatch = aliasId ? wasteTypes.find(item => item.id.toLowerCase() === aliasId) : undefined;
  return aliasMatch ? displayNameForWasteType(aliasMatch) : canonicalWasteTypeNames[aliasId ?? normalizedId] ?? wasteTypeId;
}
