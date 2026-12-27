export type BinGroupId = 'organic' | 'recycle' | 'hazard' | 'remain';

export const BIN_GROUPS: Array<{ id: BinGroupId; label: string; examples: string }> = [
  { id: 'organic', label: 'Hữu cơ', examples: 'Vỏ trái cây, thức ăn thừa' },
  { id: 'recycle', label: 'Tái chế', examples: 'Giấy, nhựa, kim loại, thủy tinh' },
  { id: 'hazard', label: 'Pin / nguy hại', examples: 'Pin, bóng đèn, đồ điện tử' },
  { id: 'remain', label: 'Còn lại', examples: 'Vải, giày dép, rác khác' },
];

function searchable(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase();
}

/** Dữ liệu cũ ghi nhóm thùng theo nhiều cách ("Rác tái chế", "Nguy hại", "recycle"…). */
export function resolveBinGroupId(value: string | undefined): BinGroupId | null {
  const text = searchable(value ?? '');
  if (!text.trim()) return null;
  if (/huu co|thuc pham|organic|biolog/.test(text)) return 'organic';
  if (/nguy hai|\bpin\b|dien tu|hazard|batter/.test(text)) return 'hazard';
  // "Không tái chế" và "giày dép" phải xét trước "tái chế" và "giấy" vì bỏ dấu thì trùng chữ.
  if (/khong tai che|con lai|khac|\bvai\b|quan ao|giay dep|remain|trash|cloth|shoe/.test(text)) return 'remain';
  if (/tai che|recycl|giay|carton|nhua|kim loai|thuy tinh|paper|cardboard|plastic|metal|glass/.test(text)) return 'recycle';
  // "Lon nhôm" phải so trên chữ còn dấu: bỏ dấu thì "lớn" thành "lon" và "nhóm" thành "nhom".
  if (/(^|[\s/])lon(?=$|[\s/])|nhôm/.test((value ?? '').normalize('NFC').toLowerCase())) return 'recycle';
  return null;
}

/** Nhãn chuẩn khi nhận ra nhóm; giữ nguyên chữ gốc khi không nhận ra. */
export function getBinGroupLabel(value: string | undefined) {
  const id = resolveBinGroupId(value);
  return BIN_GROUPS.find(group => group.id === id)?.label ?? (value?.trim() || 'Chưa rõ nhóm');
}
