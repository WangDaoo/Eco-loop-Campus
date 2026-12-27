import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

function source() {
  return readFileSync(join(__dirname, 'EngagementScreen.tsx'), 'utf8');
}

// --- Hành vi cốt lõi ---

test('EngagementScreen: title is "Chiến dịch và cộng đồng"', () => {
  assert.match(source(), /title="Chiến dịch và cộng đồng"/);
});

test('EngagementScreen: uses SegmentedControl with three segments', () => {
  const src = source();
  assert.match(src, /SegmentedControl/);
  assert.match(src, /'campaigns'/);
  assert.match(src, /'community'/);
  assert.match(src, /'impact'/);
  assert.match(src, /Chiến dịch/);
  assert.match(src, /Cộng đồng/);
  assert.match(src, /Tác động/);
});

test('EngagementScreen: uses Screen with title prop (no manual back button)', () => {
  const src = source();
  assert.match(src, /<Screen\b[^>]*title="Chiến dịch và cộng đồng"/);
  assert.doesNotMatch(src, /title="Quay lại"/);
});

test('EngagementScreen: does not use legacy colors', () => {
  const src = source();
  assert.doesNotMatch(src, /colors\.muted\b/);
  assert.doesNotMatch(src, /colors\.mint\b/);
  assert.doesNotMatch(src, /colors\.cream\b/);
  assert.doesNotMatch(src, /colors\.bgPink\b/);
  assert.doesNotMatch(src, /colors\.ecoPink\b/);
  assert.doesNotMatch(src, /colors\.ecoNav\b/);
  assert.doesNotMatch(src, /colors\.white\b/);
  assert.doesNotMatch(src, /colors\.pink\b/);
});

test('EngagementScreen: active guard prevents setState after unmount', () => {
  const src = source();
  assert.match(src, /isMountedRef/);
  assert.match(src, /isMountedRef\.current/);
});

test('EngagementScreen: active guard checks userIdRef after account change', () => {
  const src = source();
  assert.match(src, /userIdRef/);
  assert.match(src, /userIdRef\.current === currentUser\.id/);
});

test('EngagementScreen: failed first load shows error Notice with retry, not endless loading', () => {
  const src = source();
  assert.match(src, /loadError/);
  assert.match(src, /Thử lại/);
  assert.match(src, /Notice/);
  // Không để "Đang tải" cố định sau lỗi
  assert.doesNotMatch(src, /Đang tải chiến dịch[^]* forever|const.*always.*loading/i);
});

test('EngagementScreen: LoadingState shown while data is null', () => {
  const src = source();
  assert.match(src, /LoadingState/);
  assert.match(src, /loading && !data/);
});

test('EngagementScreen: data refresh after action does not blank the page', () => {
  const src = source();
  // run() sets data after action, never sets data to null
  assert.doesNotMatch(src, /setData\(null\).*run\b|run\b.*setData\(null\)/);
  // setData(null) only in useEffect at mount
  const setNullOccurrences = (src.match(/setData\(null\)/g) ?? []).length;
  assert.equal(setNullOccurrences, 1);
});

test('EngagementScreen: "Hãy tham gia trước khi đóng góp" appears once, not per campaign', () => {
  const src = source();
  // The notice is a single element outside the .map()
  const noticeCount = (src.match(/Hãy tham gia chiến dịch trước khi đóng góp/g) ?? []).length;
  assert.equal(noticeCount, 1);
  // Not inside campaigns.map
  assert.doesNotMatch(src, /campaigns\.map[\s\S]*?Hãy tham gia chiến dịch trước khi đóng góp[\s\S]*?\}\)/);
});

test('EngagementScreen: joined and running campaigns sorted first, ended last', () => {
  const src = source();
  assert.match(src, /sorted/);
  assert.match(src, /aActive/);
  assert.match(src, /aJoined/);
});

test('EngagementScreen: leaving campaign/group asks for confirmation', () => {
  const src = source();
  assert.match(src, /confirmLeave/);
  assert.match(src, /style: 'destructive'/);
});

test('EngagementScreen: "Rời" uses confirmLeave, not direct API call', () => {
  const src = source();
  assert.match(src, /confirmLeave\(/);
});

test('EngagementScreen: units displayed through getWasteUnitDisplayLabel', () => {
  const src = source();
  assert.match(src, /getWasteUnitDisplayLabel/);
  // unit wird über getWasteUnitDisplayLabel angezeigt, nicht direkt als {p.unit}
  assert.doesNotMatch(src, /\{p\.unit\}/);
  assert.doesNotMatch(src, /\{q\.unit\}/);
});

test('EngagementScreen: pending posts visible only to their author', () => {
  const src = source();
  // Top-level: show when not pending or is own post (equiv: hide when pending && !isOwn)
  assert.match(src, /status !== 'pending' \|\| isOwn/);
  // Replies: skip when pending and not own
  assert.match(src, /status === 'pending' && !rIsOwn/);
});

test('EngagementScreen: "Chờ duyệt" label for pending posts', () => {
  assert.match(source(), /Chờ duyệt/);
});

test('EngagementScreen: review rule stated in composer, not outside', () => {
  const src = source();
  assert.match(src, /Nội dung xuất hiện sau khi được duyệt/);
});

test('EngagementScreen: reply shows original post', () => {
  const src = source();
  assert.match(src, /quoteBlock/);
  assert.match(src, /parent\.message/);
});

test('EngagementScreen: compose uses Sheet', () => {
  const src = source();
  assert.match(src, /ComposeSheet/);
  assert.match(src, /Sheet/);
});

test('EngagementScreen: CO2 missing factor stated plainly', () => {
  const src = source();
  assert.match(src, /estimatedCo2Kg === null/);
  assert.match(src, /Chưa có hệ số CO2/);
});

test('EngagementScreen: impact numbers are not invented', () => {
  const src = source();
  // No hardcoded numeric values other than comparisons
  assert.doesNotMatch(src, /impact\.estimatedCo2Kg\s*=\s*\d+/);
  assert.doesNotMatch(src, /impact\.receivedWeightKg\s*=\s*\d+/);
});

test('EngagementScreen: source links shown as buttons', () => {
  const src = source();
  assert.match(src, /Linking\.openURL/);
  assert.match(src, /sourceUrls/);
});

test('EngagementScreen: does not use raw Text or TextInput from react-native', () => {
  const src = source();
  const rnImport = src.match(/import\s+\{([^}]+)\}\s+from\s+'react-native'/g) ?? [];
  for (const imp of rnImport) {
    assert.doesNotMatch(imp, /\bText\b/);
    assert.doesNotMatch(imp, /\bTextInput\b/);
  }
});

test('EngagementScreen: local types used, not Row<any>', () => {
  const src = source();
  assert.doesNotMatch(src, /type Row = Record<string, any>/);
  assert.match(src, /type CampaignRow/);
  assert.match(src, /type GroupRow/);
  assert.match(src, /type MessageRow/);
  assert.match(src, /type ImpactData/);
});

test('EngagementScreen: error handling for CAMPAIGN_CLOSED and similar codes', () => {
  const src = source();
  assert.match(src, /CAMPAIGN_CLOSED/);
  assert.match(src, /JOIN_COMMUNITY_FIRST/);
  assert.match(src, /INVALID_COMMUNITY_PARENT/);
});

test('EngagementScreen: two quick taps send a community post once', () => {
  const src = source();
  assert.match(src, /if \(busyRef\.current \|\| !group \|\| !content\.trim\(\)\) return;\s*busyRef\.current = true;/);
  assert.match(src, /finally \{\s*busyRef\.current = false;/);
});
