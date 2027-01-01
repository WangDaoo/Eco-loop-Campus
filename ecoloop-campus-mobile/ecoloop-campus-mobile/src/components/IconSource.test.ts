import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const srcDir = join(__dirname, '..');
const iconSource = readFileSync(join(__dirname, 'Icon.tsx'), 'utf8');

test('Icon hides its font character from screen readers, so VoiceOver does not read it in button names', () => {
  assert.match(iconSource, /accessible=\{false\}/);
  // iOS bỏ qua phần tử con có nhãn rỗng khi ghép tên nút; không đặt nhãn thì nó lấy ký tự của phông biểu tượng.
  assert.match(iconSource, /accessibilityLabel=""/);
  assert.match(iconSource, /importantForAccessibility="no"/);
});

test('Every screen draws icons through Icon, never straight from the icon font', () => {
  const direct = readdirSync(srcDir, { recursive: true, encoding: 'utf8' })
    .filter(name => name.endsWith('.tsx') && !name.endsWith('Icon.tsx'))
    .filter(name => readFileSync(join(srcDir, name), 'utf8').includes('@expo/vector-icons'));
  assert.deepEqual(direct, []);
});
