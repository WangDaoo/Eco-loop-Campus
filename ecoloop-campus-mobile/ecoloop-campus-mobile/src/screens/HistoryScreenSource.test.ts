import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'HistoryScreen.tsx'), 'utf8');

test('HistoryScreen renders reward redemption requests from context', () => {
  assert.match(source, /rewardRedemptions/);
  assert.match(source, /Yêu cầu đổi thưởng/);
  assert.match(source, /costPoints/);
});

test('HistoryScreen uses a dedicated reward redemption empty state', () => {
  assert.match(source, /<EmptyState/);
  assert.match(source, /Chưa có yêu cầu đổi thưởng/);
  assert.match(source, /gift-outline/);
  assert.match(source, /Khi bạn đổi quà, yêu cầu sẽ xuất hiện tại đây để theo dõi trạng thái\./);
  assert.doesNotMatch(source, /eco_cloud\.png/);
});

test('HistoryScreen renders realtime AI prediction review history from context', () => {
  assert.match(source, /aiPredictions/);
  assert.match(source, /Lịch sử AI/);
  assert.match(source, /getPredictionStatusText/);
  assert.match(source, /getPredictionSubtitle/);
});

test('HistoryScreen keeps Vietnamese UI text readable', () => {
  assert.doesNotMatch(source, /Lá»|YÃªu|Ä‘|ChÆ|tÃ¡i|VÃ|áº¢nh|chá»©ng|Ä/);
  assert.match(source, /Lịch sử của bạn/);
  assert.match(source, /Giao dịch tái chế/);
});

test('HistoryScreen shows proof images visually instead of raw URLs', () => {
  assert.match(source, /proofPreviewRecord/);
  assert.match(source, /Ảnh minh chứng/);
  assert.match(source, /<RemoteImage\s+uri=\{item\.proofImage\.imageUrl\}/);
  assert.doesNotMatch(source, /Ảnh chứng minh: \{item\.proofImage\.imageUrl\}/);
});

test('HistoryScreen shows unscanned codes past their deadline as expired', () => {
  assert.match(source, /displaySubmissionStatus\(item\)/);
  assert.doesNotMatch(source, /getSubmissionStatusLabel\(item\.status\)/);
});

test('HistoryScreen gives volunteers tabs for their own work instead of the student ones', () => {
  assert.match(source, /VOLUNTEER_SEGMENTS/);
  assert.match(source, /label: 'Đã xử lý'/);
  assert.match(source, /label: 'Đang chờ'/);
  assert.match(source, /isWaitingForVolunteer\(item\)/);
});

test('HistoryScreen opens the full-size proof picture from inside the detail sheet', () => {
  // iOS bỏ qua Modal thứ hai nếu nó nằm cạnh (không nằm trong) Modal đang mở.
  const sheet = source.slice(source.indexOf('title="Chi tiết lượt tái chế"'), source.indexOf('</Sheet>'));
  assert.match(sheet, /<Modal\s+visible=\{Boolean\(proofPreviewRecord\)\}/);
  assert.equal(source.match(/<Modal\b/g)?.length, 1);
});
