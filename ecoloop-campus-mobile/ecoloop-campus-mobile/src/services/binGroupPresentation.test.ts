import assert from 'node:assert/strict';
import test from 'node:test';
import { getBinGroupLabel, resolveBinGroupId } from './binGroupPresentation';

// Cùng bộ nhãn với GROUP_ALIASES của trang quản trị để hai bên xếp nhóm giống nhau.
const aliases = {
  organic: ['Hữu cơ', 'rác hữu cơ', 'thực phẩm', 'organic', 'biological'],
  recycle: ['Tái chế', 'nhựa', 'chai nhựa', 'Giấy', 'carton', 'Giấy / carton', 'bìa carton', 'Lon kim loại', 'Lon nhôm', 'thủy tinh', 'thuỷ tinh', 'recycle', 'recyclable'],
  hazard: ['Pin / nguy hại', 'pin', 'điện tử', 'rác điện tử', 'nguy hại', 'hazard', 'battery'],
  remain: ['Còn lại', 'không tái chế', 'khác', 'rác khác', 'rác còn lại', 'vải', 'quần áo', 'Giày dép', 'remain', 'trash'],
} as const;

test('resolveBinGroupId groups every label the backend and web admin use', () => {
  for (const [group, labels] of Object.entries(aliases)) {
    for (const label of labels) assert.equal(resolveBinGroupId(label), group, label);
  }
});

test('getBinGroupLabel keeps unknown labels readable instead of guessing a group', () => {
  assert.equal(getBinGroupLabel('Lon kim loại'), 'Tái chế');
  assert.equal(getBinGroupLabel('Thu gom đặc biệt'), 'Thu gom đặc biệt');
  assert.equal(resolveBinGroupId('Nhóm cỡ lớn'), null);
  assert.equal(getBinGroupLabel(''), 'Chưa rõ nhóm');
  assert.equal(resolveBinGroupId(undefined), null);
});
