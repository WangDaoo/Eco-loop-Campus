import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { AVATAR_MAX_PX, avatarResizeActions, isOwnAvatarPhoto } from './avatarPhotoRules';

// pickAndResizeAvatarPhoto dùng expo-image-picker (React Native), không thể chạy trong Node.js,
// nên hàm đó chỉ được kiểm tra qua mã nguồn; phần quy tắc thuần túy được chạy thật.
const source = readFileSync(join(__dirname, 'avatarPhoto.ts'), 'utf8');

test('isOwnAvatarPhoto: nhận ra ảnh tự tải lên, cả đường dẫn ngắn lẫn đầy đủ', () => {
  assert.equal(isOwnAvatarPhoto({ avatarKey: '', avatarUrl: '/uploads/profile-photos/abc123.jpg' }), true);
  assert.equal(isOwnAvatarPhoto({ avatarKey: undefined, avatarUrl: 'http://10.0.2.2:8000/uploads/profile-photos/a.jpg' }), true);
});

test('isOwnAvatarPhoto: trả về false khi đang dùng ảnh mẫu hoặc không có ảnh', () => {
  assert.equal(isOwnAvatarPhoto({ avatarKey: 'preset-1', avatarUrl: undefined }), false);
  assert.equal(isOwnAvatarPhoto({ avatarKey: 'preset-2', avatarUrl: '/uploads/profile-photos/xyz.jpg' }), false);
  assert.equal(isOwnAvatarPhoto({ avatarKey: '', avatarUrl: '/uploads/predictions/img.jpg' }), false);
  assert.equal(isOwnAvatarPhoto({ avatarKey: undefined, avatarUrl: undefined }), false);
});

test('avatarResizeActions: ảnh lớn được thu theo cạnh dài nhất', () => {
  assert.deepEqual(avatarResizeActions(3000, 2000), [{ resize: { width: AVATAR_MAX_PX } }]);
  assert.deepEqual(avatarResizeActions(2000, 3000), [{ resize: { height: AVATAR_MAX_PX } }]);
  assert.deepEqual(avatarResizeActions(1500, 1500), [{ resize: { height: AVATAR_MAX_PX } }]);
});

test('avatarResizeActions: không phóng to ảnh nhỏ', () => {
  assert.deepEqual(avatarResizeActions(300, 300), []);
  assert.deepEqual(avatarResizeActions(AVATAR_MAX_PX, 400), []);
});

// Kiểm tra cấu trúc nguồn của hàm pickAndResizeAvatarPhoto
test('pickAndResizeAvatarPhoto dùng front camera khi source là camera', () => {
  assert.match(source, /CameraType\.front/);
});

test('pickAndResizeAvatarPhoto set allowsEditing và aspect [1,1]', () => {
  assert.match(source, /allowsEditing: true/);
  assert.match(source, /aspect: \[1, 1\]/);
});

test('pickAndResizeAvatarPhoto dùng launchImageLibraryWithFallback khi source là library', () => {
  assert.match(source, /launchImageLibraryWithFallback/);
});

test('pickAndResizeAvatarPhoto luôn xuất JPEG và dùng quy tắc thu nhỏ chung', () => {
  assert.match(source, /avatarResizeActions\(asset\.width, asset\.height\)/);
  assert.match(source, /AVATAR_JPEG_QUALITY/);
  assert.match(source, /SaveFormat\.JPEG/);
});

test('pickAndResizeAvatarPhoto trả về null khi người dùng huỷ (canceled)', () => {
  assert.match(source, /pickerResult\.canceled/);
  assert.match(source, /return null/);
});
