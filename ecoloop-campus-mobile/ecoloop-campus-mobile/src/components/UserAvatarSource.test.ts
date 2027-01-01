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
  const remoteImage = readFileSync(join(__dirname, 'RemoteImage.tsx'), 'utf8');
  assert.match(source, /<CachedSvg uri=\{imageUri\} retryKey=\{retryKey\}/);
  assert.match(remoteImage, /const svgCache = new Map<string, string>\(\)/);
  assert.doesNotMatch(source, /<SvgUri/);
});

test('UserAvatar M3: no avatarKey → drawn default face, not a random preset picture', () => {
  // Chỉ dùng ảnh preset khi avatarKey khớp rõ ràng với option.key
  assert.match(source, /avatarKey && option\.key === avatarKey/);
  assert.doesNotMatch(source, /imageUri = avatarUrl \|\| option\.imageUrl/);
});

test('UserAvatar M3: retries failed image loads with backoff before showing drawn face', () => {
  assert.match(source, /MAX_LOAD_RETRIES/);
  assert.match(source, /handleLoadError/);
  assert.match(source, /retryKey/);
  assert.match(source, /finallyFailed/);
});

test('UserAvatar shows the drawn face while it retries, not an empty frame', () => {
  assert.match(source, /setWaitingRetry\(true\);\s*const delay/);
  assert.match(source, /\{!showImage \|\| waitingRetry \? \([\s\S]*?<DefaultFace option=\{option\} \/>/);
  // Tải được ảnh thì bỏ mặt vẽ, nếu không nó lộ ra dưới ảnh có nền trong suốt.
  assert.match(source, /const handleLoad = \(\) => setWaitingRetry\(false\)/);
  assert.equal(source.match(/onLoad=\{handleLoad\}/g)?.length, 2);
});
