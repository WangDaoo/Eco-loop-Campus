import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const read = (name: string) => readFileSync(join(__dirname, name), 'utf8');
const scene = read('LoginScene.tsx');
const motion = read('LoginSceneMotion.ts');
const parts = [scene, motion, read('LoginSceneMascot.tsx'), read('LoginSceneBins.tsx'), read('LoginSceneBackdrop.tsx'), read('Mascot.tsx')];
const screen = read('../screens/LoginScreen.tsx');
const notice = read('Notice.tsx');

test('cảnh đăng nhập chạy hoạt ảnh ở luồng giao diện và không thêm thư viện', () => {
  for (const source of parts) {
    assert.doesNotMatch(source, /useNativeDriver:\s*false/);
    assert.doesNotMatch(source, /reanimated|lottie|skia|gesture-handler/i);
  }
});

test('trình đọc màn hình bỏ qua phần hình, nút chạm vào linh vật không nhận tiêu điểm', () => {
  assert.match(scene, /accessibilityElementsHidden\s+importantForAccessibility="no-hide-descendants"/);
  assert.match(scene, /<Pressable\s+accessible=\{false\}/);
  assert.match(read('Mascot.tsx'), /accessible=\{false\} importantForAccessibility="no-hide-descendants"/);
});

test('cảnh đứng yên khi người dùng bật giảm chuyển động hoặc màn hình bị che', () => {
  assert.match(motion, /isReduceMotionEnabled/);
  assert.match(motion, /reduceMotionChanged/);
  assert.match(scene, /const active = useIsFocused\(\)/);
  assert.match(scene, /moving=\{active && !reduce\}/);
});

test('màn đăng nhập báo cho linh vật biết người dùng đang làm gì', () => {
  assert.match(screen, /passwordShown \? 'peek' : 'hide'/);
  assert.match(screen, /emailFocused \? 'look' : 'idle'/);
  assert.match(screen, /onRevealChange=\{setPasswordShown\}/);
  assert.match(screen, /compact=\{keyboardOpen\}/);
  assert.match(screen, /await signIn\(role, email, password\)/);
});

test('ô trống và màn mở app dùng linh vật vẽ bằng nét, không dùng ảnh PNG cũ', () => {
  assert.match(notice, /<Mascot size=\{size\}/);
  assert.doesNotMatch(notice, /\.png/);
});
