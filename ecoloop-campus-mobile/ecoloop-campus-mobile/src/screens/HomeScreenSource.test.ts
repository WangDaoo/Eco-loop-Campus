import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'HomeScreen.tsx'), 'utf8');

test('HomeScreen does not let students manually advance mission progress', () => {
  assert.doesNotMatch(source, /handleMissionAction/);
  assert.match(source, /Tự cộng khi lượt gửi được xác nhận/);
});

test('HomeScreen uses the refreshed campus task frame', () => {
  assert.doesNotMatch(source, /Ã|Â|Ä/);
  assert.match(source, />Nhiệm vụ<\/Text>/);
  assert.match(source, /navigation\.navigate\('Submit'\)/);
});

test('HomeScreen opens the real feedback form for feedback missions', () => {
  assert.match(source, /focusFeedback:\s*true/);
  assert.doesNotMatch(source, /Thực hiện hành động: \$\{actionLabel\}/);
});

test('HomeScreen formats points the Vietnamese way', () => {
  assert.match(source, /toLocaleString\('vi-VN'\)/);
  assert.doesNotMatch(source, /en-US/);
});

test('HomeScreen hides expired QR codes from the open submission card', () => {
  assert.match(source, /isSubmissionQrActive\(item\.status\) \|\| !getSubmissionExpiryInfo\(item\.expiredAt\)\.expired/);
});

test('HomeScreen links to history, campaigns, ranking, moments and the inbox', () => {
  for (const route of ['History', 'Engagement', 'Leaderboard', 'DailyTools', 'Moments']) {
    assert.match(source, new RegExp(`navigate\\('${route}'\\)`));
  }
});

// --- M36: auto-shrink shortcut label ---

test('HomeScreen M36: Shortcut label uses adjustsFontSizeToFit and maxFontSizeMultiplier', () => {
  assert.match(source, /adjustsFontSizeToFit/);
  assert.match(source, /minimumFontScale/);
  assert.match(source, /maxFontSizeMultiplier/);
});

// --- M37: open submission card badge wrap ---

test('HomeScreen M37: openHead allows flexWrap for badge to wrap below title', () => {
  assert.match(source, /openHead[\s\S]{1,200}flexWrap: 'wrap'/);
  assert.match(source, /openTitle[\s\S]{1,100}flexShrink: 1/);
});
