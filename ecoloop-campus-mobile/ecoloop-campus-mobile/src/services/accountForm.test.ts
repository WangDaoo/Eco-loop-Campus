import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { accountFieldError, accountServerError, MIN_PASSWORD_LENGTH } from './accountForm';

const backend = readFileSync(join(__dirname, '../../../../backend/app.py'), 'utf8');

test('every empty account field says what to enter', () => {
  assert.equal(accountFieldError('name', '  '), 'Nhập họ và tên.');
  assert.equal(accountFieldError('facultyCode', ''), 'Chọn khoa.');
  assert.equal(accountFieldError('password', ''), 'Nhập mật khẩu.');
});

test('values the server accepts pass', () => {
  assert.equal(accountFieldError('email', 'an@utehy.edu.vn'), undefined);
  assert.equal(accountFieldError('studentCode', ' 10123001 '), undefined);
  assert.equal(accountFieldError('studentCode', 'sv10123001'), undefined);
  assert.equal(accountFieldError('phoneNumber', '090 123.45-67'), undefined);
  assert.equal(accountFieldError('password', 'abcdef'), undefined);
});

test('values the server refuses are explained before sending', () => {
  assert.match(accountFieldError('email', 'an@utehy') ?? '', /chưa đúng dạng/);
  assert.match(accountFieldError('studentCode', '1012') ?? '', /6–20/);
  assert.match(accountFieldError('phoneNumber', '84901234567') ?? '', /bắt đầu bằng 0/);
  assert.match(accountFieldError('password', 'abcde') ?? '', /ít nhất 6 ký tự/);
});

test('the form rules are the ones the server enforces', () => {
  assert.ok(backend.includes(`if len(str(password or "")) < ${MIN_PASSWORD_LENGTH}:`));
  assert.ok(backend.includes('re.fullmatch(r"[A-Z0-9]{6,20}", student_code)'));
  assert.ok(backend.includes('re.fullmatch(r"0\\d{9}", phone_number)'));
});

test('server codes land on the matching field with a readable sentence', () => {
  assert.equal(accountServerError('INVALID_SCHOOL_EMAIL').field, 'email');
  assert.equal(accountServerError('Email đã tồn tại').field, 'email');
  assert.equal(accountServerError('STUDENT_CODE_EXISTS').field, 'studentCode');
  assert.equal(accountServerError('INVALID_FACULTY').field, 'facultyCode');
  assert.equal(accountServerError('INVALID_PHONE_NUMBER').field, 'phoneNumber');
  assert.doesNotMatch(accountServerError('INVALID_STUDENT_CODE').text, /INVALID/);
});

test('other server errors stay general instead of blaming a field', () => {
  assert.deepEqual(accountServerError('Thiếu tên hoặc email'), { field: 'general', text: 'Thiếu tên hoặc email' });
});
