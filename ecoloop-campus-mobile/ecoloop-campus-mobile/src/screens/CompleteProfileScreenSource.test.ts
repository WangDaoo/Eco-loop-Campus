import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'CompleteProfileScreen.tsx'), 'utf8');

test('CompleteProfileScreen collects only the approved HYUTE student profile fields', () => {
  assert.match(source, /Mã sinh viên/);
  assert.match(source, /Số điện thoại/);
  assert.match(source, /faculties\.map/);
  assert.match(source, /facultyCode/);
  assert.doesNotMatch(source, /Chuyên ngành|chuyên ngành|specialization/);
  assert.doesNotMatch(source, /Mã lớp|classCode/);
  assert.doesNotMatch(source, /Ngành học|major/);
});

test('CompleteProfileScreen uses resolveFacultyDisplayName for faculty labels', () => {
  assert.match(source, /resolveFacultyDisplayName/);
  assert.match(source, /facultyCode: faculty\.code/);
  assert.match(source, /facultyName: faculty\.name/);
});

test('CompleteProfileScreen offers sign-out as a quiet action', () => {
  assert.match(source, /signOut/);
  assert.match(source, /Đăng xuất/);
});

test('CompleteProfileScreen shows only the missing fields', () => {
  // Mỗi ô được bao bởi điều kiện kiểm tra xem trường đó đã có chưa.
  assert.match(source, /needsStudentCode/);
  assert.match(source, /needsFaculty/);
  assert.match(source, /needsPhone/);
});

test('CompleteProfileScreen shows server error without Alert', () => {
  assert.doesNotMatch(source, /Alert\.alert/);
  assert.match(source, /serverError/);
  assert.match(source, /Notice/);
});

test('CompleteProfileScreen uses Screen component and new design tokens, not legacy colors', () => {
  assert.match(source, /<Screen/);
  assert.doesNotMatch(source, /colors\.cream|colors\.muted|colors\.white|colors\.green|colors\.coralDark/);
});

test('CompleteProfileScreen uses TextField and SelectField components', () => {
  assert.match(source, /TextField/);
  assert.match(source, /SelectField/);
});

test('CompleteProfileScreen pre-fills fields from currentUser', () => {
  assert.match(source, /currentUser\.studentCode/);
  assert.match(source, /currentUser\.facultyCode/);
  assert.match(source, /currentUser\.phoneNumber/);
});

test('CompleteProfileScreen calls completeProfile with uppercase student code', () => {
  assert.match(source, /studentCode.*toUpperCase\(\)/);
});

test('CompleteProfileScreen M1: handleBlur preserves server error when local check passes (nullish coalescing)', () => {
  assert.match(source, /accountFieldError\(field, values\[field\]\) \?\? prev\[field\]/);
});
