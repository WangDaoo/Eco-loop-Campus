import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'AboutScreen.tsx'), 'utf8');

test('AboutScreen uses polished Vietnamese Eco-loop copy', () => {
  assert.match(source, /Về Eco-loop Campus/);
  assert.match(source, /sinh viên/);
  assert.match(source, /trạm thu gom/);
  assert.match(source, /điểm/);
  assert.doesNotMatch(source, /Ve Ecoloop|giup sinh vien|phan loai rac|quet QR|doi thuong|Back/);
});

test('AboutScreen shows all four bin groups from BIN_GROUPS', () => {
  assert.match(source, /BIN_GROUPS/);
  assert.match(source, /BinGroupMark/);
});

test('AboutScreen uses Screen title instead of a custom back button', () => {
  assert.match(source, /title="Về Eco-loop Campus"/);
  assert.doesNotMatch(source, /navigation\.pop\(\)|navigation\.goBack\(\)/);
});

test('AboutScreen handles support contact via mailto link', () => {
  assert.match(source, /ecoloopcampus@hyute\.edu\.vn/);
  assert.match(source, /mailto:ecoloopcampus@hyute\.edu\.vn/);
});
