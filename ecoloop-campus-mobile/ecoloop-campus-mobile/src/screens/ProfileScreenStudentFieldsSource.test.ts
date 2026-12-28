import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'ProfileScreen.tsx'), 'utf8');

test('ProfileScreen shows the authoritative student code faculty and phone fields', () => {
  assert.match(source, /user\.studentCode/);
  assert.match(source, /resolveFacultyDisplayName/);
  assert.match(source, /user\.phoneNumber/);
  assert.match(source, /Mã sinh viên/);
  assert.match(source, /Số điện thoại/);
});

test('ProfileScreen keeps the profile title separate from the selected avatar label', () => {
  assert.match(source, /styles\.summaryTitle\}>\{user\.name/);
  assert.doesNotMatch(source, /styles\.summaryTitle\}>\{selectedAvatar\.label\}/);
});

test('ProfileScreen uses the cleaned faculty label in summary metadata', () => {
  assert.match(source, /styles\.summaryMeta\}>\{facultyLabel/);
  assert.doesNotMatch(source, /styles\.summaryMeta\}>\{user\.group \|\|/);
});

test('ProfileScreen shows the official support email from the support action', () => {
  assert.match(source, /ecoloopcampus@hyute\.edu\.vn/);
  assert.match(source, /mailto:ecoloopcampus@hyute\.edu\.vn/);
});

test('ProfileScreen handles avatar update errors instead of letting them go unhandled', () => {
  // Trước đây updateAvatar thất bại là lỗi không được xử lý và modal giữ nguyên mà không báo gì
  assert.match(source, /avatarError/);
  assert.match(source, /setAvatarError/);
});

test('ProfileScreen uses inline field errors instead of Alerts for password validation', () => {
  assert.match(source, /currentPasswordError/);
  assert.match(source, /newPasswordError/);
  assert.match(source, /confirmPasswordError/);
  // Lỗi validation trường không được hiển thị qua Alert mà qua TextField error prop
  assert.doesNotMatch(source, /Alert\.alert\('Cần mật khẩu hiện tại'/);
  assert.doesNotMatch(source, /Alert\.alert\('Mật khẩu chưa hợp lệ'/);
  assert.doesNotMatch(source, /Alert\.alert\('Mật khẩu chưa khớp'/);
});

test('ProfileScreen skips the History row for volunteers who already have it as a tab', () => {
  // Tình nguyện viên đã có tab Lịch sử; sinh viên cần hàng điều hướng riêng
  assert.match(source, /user\.role === 'student'/);
  assert.match(source, /navigate\('History'\)/);
});

test('ProfileScreen M33: shows "Mã tình nguyện viên" for volunteers not "Mã sinh viên"', () => {
  assert.match(source, /Mã tình nguyện viên/);
  assert.match(source, /user\.role === 'volunteer' \? 'Mã tình nguyện viên' : 'Mã sinh viên'/);
});

test('ProfileScreen M4: clears field-level password errors when user types a correction', () => {
  assert.match(source, /setCurrentPasswordError\(''\)/);
  assert.match(source, /setNewPasswordError\(''\)/);
  assert.match(source, /setConfirmPasswordError\(''\)/);
});

test('ProfileScreen M3: avatar grid marks selected only when key explicitly matches user.avatarKey', () => {
  assert.match(source, /option\.key === user\.avatarKey/);
  assert.doesNotMatch(source, /user\.avatarKey \|\| avatarOptions\[0\]\?\.key/);
});

test('ProfileScreen: có nút Chụp ảnh và Chọn từ thư viện', () => {
  assert.match(source, /Chụp ảnh/);
  assert.match(source, /Chọn từ thư viện/);
  assert.match(source, /handlePickPhoto/);
});

test('ProfileScreen: gọi uploadAvatarPhoto và deleteAvatarPhoto từ context', () => {
  assert.match(source, /uploadAvatarPhoto/);
  assert.match(source, /deleteAvatarPhoto/);
});

test('ProfileScreen: nút Gỡ ảnh chỉ hiện khi isOwnAvatarPhoto trả về true', () => {
  assert.match(source, /isOwnAvatarPhoto/);
  assert.match(source, /Gỡ ảnh/);
  assert.match(source, /handleDeletePhoto/);
});

test('ProfileScreen: preset grid không đánh dấu khi đang dùng ảnh riêng', () => {
  // Dòng selected phải kiểm tra cả isOwnAvatarPhoto
  assert.match(source, /!isOwnAvatarPhoto\(user\) && option\.key === user\.avatarKey/);
});

test('ProfileScreen: nhập từ pickAndResizeAvatarPhoto qua avatarPhoto service', () => {
  assert.match(source, /pickAndResizeAvatarPhoto/);
  assert.match(source, /avatarPhoto/);
});

test('ProfileScreen: guard chống bấm đúp bằng avatarActionRef', () => {
  assert.match(source, /avatarActionRef/);
});

test('ProfileScreen: khi quyền bị từ chối hẳn thì đề nghị mở cài đặt', () => {
  assert.match(source, /canAskAgain/);
  assert.match(source, /openSettings/);
});
