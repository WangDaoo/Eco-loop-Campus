import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { accountServerError } from '../services/accountForm';

const source = readFileSync(join(__dirname, 'RegisterScreen.tsx'), 'utf8');

test('RegisterScreen collects only the approved HYUTE student profile fields', () => {
  assert.match(source, /Mã sinh viên/);
  assert.match(source, /Số điện thoại/);
  assert.match(source, /faculties\.map/);
  assert.match(source, /facultyCode/);
  assert.doesNotMatch(source, /Chuyên ngành|chuyên ngành|specialization/);
  assert.doesNotMatch(source, /Mã lớp|classCode/);
  assert.doesNotMatch(source, /Ngành học|major/);
});

test('RegisterScreen sanitizes broken faculty names from the backend catalog', () => {
  assert.match(source, /resolveFacultyDisplayName/);
  assert.match(source, /facultyCode: faculty\.code/);
  assert.match(source, /facultyName: faculty\.name/);
});

test('RegisterScreen explains the school email requirement instead of showing an API code', () => {
  // Nội dung từng lỗi được kiểm trong services/accountForm.test.ts.
  assert.equal(accountServerError('INVALID_SCHOOL_EMAIL').field, 'email');
  assert.match(accountServerError('INVALID_SCHOOL_EMAIL').text, /email trường/);
  assert.match(source, /accountServerError\(message\)/);
});

test('RegisterScreen uses SegmentedControl for role selection', () => {
  assert.match(source, /SegmentedControl/);
  assert.match(source, /Sinh viên/);
  assert.match(source, /Tình nguyện viên/);
});

test('RegisterScreen shows inline volunteer approval notice instead of hiding it', () => {
  // Tình nguyện viên cần được phê duyệt: thông tin này hiện ngay trên màn hình.
  assert.match(source, /phê duyệt/);
});

test('RegisterScreen maps email already-used server error to the email field', () => {
  assert.equal(accountServerError('Email đã tồn tại').field, 'email');
});

test('RegisterScreen maps duplicate student code server error to the studentCode field', () => {
  assert.equal(accountServerError('STUDENT_CODE_EXISTS').field, 'studentCode');
});

test('RegisterScreen shows full success state on page instead of an Alert', () => {
  // Alert.alert bị loại bỏ theo thiết kế mới.
  assert.doesNotMatch(source, /Alert\.alert/);
  assert.match(source, /success/);
});

test('RegisterScreen uses Screen component and new design tokens, not legacy colors', () => {
  assert.match(source, /<Screen/);
  // Không dùng màu cũ
  assert.doesNotMatch(source, /colors\.cream|colors\.muted|colors\.white|colors\.green|colors\.coralDark/);
  // Không render trực tiếp <Text hay <TextInput từ react-native (chỉ import type cho ref là được).
  assert.doesNotMatch(source, /<Text\s+style=\{styles\./);
});

test('RegisterScreen uses TextField and SelectField components', () => {
  assert.match(source, /TextField/);
  assert.match(source, /SelectField/);
});

test('RegisterScreen M1: handleBlur preserves server error when local check passes (nullish coalescing)', () => {
  // Lỗi từ server không được xóa khi người dùng chưa thay đổi giá trị ô nhập.
  assert.match(source, /accountFieldError\(field, values\[field\]\) \?\? prev\[field\]/);
});

test('RegisterScreen password field uses built-in show/hide from TextField component', () => {
  // password prop trên TextField kích hoạt nút hiện/ẩn.
  assert.match(source, /password/);
  // Không tự triển khai nút hiện/ẩn riêng.
  assert.doesNotMatch(source, /secureTextEntry.*useState|useState.*secureTextEntry/);
});

test('RegisterScreen states the password rule the server enforces', () => {
  assert.match(source, /Ít nhất \$\{MIN_PASSWORD_LENGTH\} ký tự/);
  assert.doesNotMatch(source, /chữ hoa/);
});

test('RegisterScreen lets the open session switch screens after a student signs up', () => {
  // Sau khi đăng ký, App.tsx đã bỏ nhóm màn Login/Register nên không được điều hướng tới Login.
  const submit = source.slice(source.indexOf('const handleSubmit'), source.indexOf('if (success)'));
  assert.doesNotMatch(submit, /navigate\('Login'\)/);
  assert.match(submit, /showToast/);
});

test('RegisterScreen mở với đúng vai trò đang chọn ở màn đăng nhập', () => {
  const login = readFileSync(join(__dirname, 'LoginScreen.tsx'), 'utf8');
  assert.match(login, /navigate\('Register', \{ role \}\)/);
  assert.match(source, /useState<UserRole>\(route\.params\?\.role \?\? 'student'\)/);
});
