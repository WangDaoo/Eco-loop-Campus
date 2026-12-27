import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'LeaderboardScreen.tsx'), 'utf8');

test('LeaderboardScreen shows user avatars and highlights the current profile', () => {
  assert.match(source, /UserAvatar/);
  assert.match(source, /currentUser/);
  assert.match(source, /styles\.currentUserRow/);
  assert.match(source, /row\.id === currentUser\.id/);
});

test('LeaderboardScreen uses a scrollable page so long rankings can be browsed', () => {
  assert.match(source, /<Screen\s+scroll/);
});

test('LeaderboardScreen limits the visible ranking list to 20 users', () => {
  assert.match(source, /selectLeaderboardUsers\(users,\s*20\)/);
});

test('LeaderboardScreen highlights the top three ranks as gold, silver, and bronze', () => {
  assert.match(source, /row\.rank === 1 && styles\.top/);
  assert.match(source, /row\.rank === 2 && styles\.second/);
  assert.match(source, /row\.rank === 3 && styles\.third/);
  assert.match(source, /top:\s*\{[\s\S]*backgroundColor:\s*colors\.gold/);
  assert.match(source, /second:\s*\{[\s\S]*backgroundColor:\s*'#C0C0C0'/);
  assert.match(source, /third:\s*\{[\s\S]*backgroundColor:\s*'#CD7F32'/);
});

test('LeaderboardScreen keeps long names and scores from overlapping', () => {
  assert.match(source, /numberOfLines=\{1\}/);
  assert.match(source, /ellipsizeMode="tail"/);
  assert.match(source, /point:\s*\{[^}]*flexShrink:\s*0/);
  assert.match(source, /rowBody:\s*\{[\s\S]*minWidth:\s*0/);
});

test('LeaderboardScreen lists ranks in one group at the page width instead of separate indented cards', () => {
  assert.match(source, /<ListGroup>\s*\{rows\.map/);
  assert.match(source, /<UserAvatar[^>]*size=\{40\}/);
  assert.doesNotMatch(source, /width:\s*'92%'/);
  // Vị trí của bạn là một thẻ tóm tắt, không lặp lại nguyên một hàng trong danh sách.
  assert.match(source, /Hạng \{ownRank\.rank\}/);
});

test('LeaderboardScreen shows the signed-in student own position and points to next rank', () => {
  assert.match(source, /ownRank/);
  assert.match(source, /pointsToNextRank/);
  // Không còn dùng mascot ảnh trong trạng thái trống
  assert.doesNotMatch(source, /mascot_1\.png/);
  assert.doesNotMatch(source, /require\(.*mascot/);
});

test('LeaderboardScreen uses Screen title bar instead of a custom back button', () => {
  assert.match(source, /title="Bảng xếp hạng"/);
  assert.doesNotMatch(source, /navigation\.goBack\(\)/);
});
