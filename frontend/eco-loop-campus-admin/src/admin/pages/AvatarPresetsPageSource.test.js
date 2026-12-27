const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const source = readFileSync(join(__dirname, 'AvatarPresetsPage.js'), 'utf8');

test('AvatarPresetsPage lets admins manage server-provided avatar presets', () => {
  expect(source).toMatch(/backendAvatarStore/);
  expect(source).toMatch(/listAvatarPresets/);
  expect(source).toMatch(/saveAvatarPreset/);
  expect(source).not.toMatch(/uploadAvatarPresetImage/);
  expect(source).toMatch(/type="file"/);
  expect(source).toMatch(/Ảnh đại diện để sinh viên và tình nguyện viên chọn/);
  expect(source).not.toMatch(/Supabase/);
});

test('AvatarPresetsPage keeps avatar management to code, name, and image upload only', () => {
  expect(source).toMatch(/Mã avatar/);
  expect(source).toMatch(/Tên avatar/);
  expect(source).toMatch(/"Ảnh mới" : "Ảnh"/);
  expect(source).not.toMatch(/URL ảnh/);
  expect(source).not.toMatch(/Thứ tự/);
  expect(source).not.toMatch(/Trạng thái/);
  expect(source).not.toMatch(/Màu nền|Màu khung|Màu nhấn|Màu nét mặt/);
  expect(source).not.toMatch(/sortOrder/);
  expect(source).not.toMatch(/row\.background|row\.tile|row\.accent|row\.face/);
  expect(source).not.toMatch(/--avatar-bg|--avatar-tile|--avatar-accent|--avatar-face/);
});

test('AvatarPresetsPage lets admins rename an avatar or replace its image without restoring old fields', () => {
  expect(source).toMatch(/editingKey/);
  expect(source).toMatch(/openEditForm/);
  expect(source).toMatch(/Sửa avatar/);
  expect(source).toMatch(/!selectedFile && !editingKey/);
  expect(source).toMatch(/disabled=\{Boolean\(editingKey\)/);
  expect(source).not.toMatch(/URL ảnh/);
  expect(source).not.toMatch(/Thứ tự/);
  expect(source).not.toMatch(/Trạng thái/);
  expect(source).not.toMatch(/Màu nền|Màu khung|Màu nhấn|Màu nét mặt/);
});

test('AvatarPresetsPage lets admins delete an avatar preset from the backend', () => {
  expect(source).toMatch(/deleteAvatarPreset/);
  expect(source).toMatch(/Xóa/);
  // Xóa qua modal xác nhận, không dùng window.confirm
  expect(source).toMatch(/confirmDelete/);
  expect(source).toMatch(/Đã xóa avatar/);
});
