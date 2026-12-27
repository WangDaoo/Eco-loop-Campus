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
  assert.match(source, /title="Nhiệm vụ"/);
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

test('HomeScreen links to history, campaigns, ranking and the inbox', () => {
  for (const route of ['History', 'Engagement', 'Leaderboard', 'DailyTools']) {
    assert.match(source, new RegExp(`navigate\\('${route}'\\)`));
  }
});
