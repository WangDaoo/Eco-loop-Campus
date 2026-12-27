import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'UserAvatar.tsx'), 'utf8');

test('UserAvatar scales its frame and stays inside its box so small avatars do not overlap neighbours', () => {
  assert.match(source, /frameRadius\s*=\s*Math\.round\(size \* 0\.26\)/);
  assert.match(source, /width:\s*size,\s*height:\s*size,\s*borderRadius:\s*frameRadius/);
  assert.match(source, /overflow:\s*'hidden'/);
  assert.doesNotMatch(source, /(?:top|left|right|bottom):\s*-/);
  assert.doesNotMatch(source, /elevation|shadow/);
});

test('UserAvatar keeps downloaded SVG presets so avatars do not blink on every screen', () => {
  assert.match(source, /const svgCache = new Map<string, string>\(\)/);
  assert.match(source, /<CachedSvg uri=\{imageUri\} onError=\{\(\) => setFailed\(true\)\} \/>/);
  assert.doesNotMatch(source, /SvgUri/);
});
