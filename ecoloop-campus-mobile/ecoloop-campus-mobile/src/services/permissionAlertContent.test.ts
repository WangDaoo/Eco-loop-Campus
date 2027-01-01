import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { permissionAlertContent } from './permissionAlertContent';

test('a first refusal keeps the short request without a settings button', () => {
  assert.deepEqual(permissionAlertContent('camera', 'quét QR', true), {
    title: 'Cần quyền camera',
    message: 'Hãy cấp quyền camera để quét QR.',
    offerSettings: false,
  });
});

test('once the system stops asking, the alert leads to the phone settings', () => {
  const content = permissionAlertContent('library', 'chọn ảnh rác', false);
  assert.equal(content.title, 'Cần quyền ảnh');
  assert.equal(content.message, 'Hãy vào Cài đặt điện thoại và cấp quyền thư viện ảnh cho ứng dụng để chọn ảnh rác.');
  assert.equal(content.offerSettings, true);
});

test('the scanner and submit screens pass on whether the system can still ask', () => {
  for (const [file, count] of [['ScannerScreen', 3], ['SubmitScreen', 3]] as const) {
    const source = readFileSync(join(__dirname, '..', 'screens', `${file}.tsx`), 'utf8');
    assert.equal(source.match(/showPermissionAlert\([^)]*canAskAgain\)/g)?.length, count, file);
    assert.doesNotMatch(source, /Alert\.alert\('Cần quyền/, file);
  }
});
