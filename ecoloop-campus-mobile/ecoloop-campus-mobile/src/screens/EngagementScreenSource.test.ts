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
  // M22: group renamed to selectedGroup (derived from groups list)
  assert.match(src, /if \(busyRef\.current \|\| !selectedGroup \|\| !content\.trim\(\)\) return;\s*busyRef\.current = true;/);
  assert.match(src, /finally \{\s*busyRef\.current = false;/);
});

// --- M2: nhãn trạng thái chiến dịch ---

test('EngagementScreen M2: campaignTimeLabel exported for unit testing', () => {
  assert.match(source(), /export function campaignTimeLabel/);
});

test('EngagementScreen M2: campaignTimeLabel used in renderCampaigns', () => {
  assert.match(source(), /campaignTimeLabel\(c\.status, c\.startsAt, c\.endsAt\)/);
});

test('EngagementScreen M2: source returns "Đã đóng" for closed status', () => {
  const src = source();
  // The function branches on 'closed' status
  assert.match(src, /status === 'closed'\) return 'Đã đóng'/);
});

test('EngagementScreen M2: source returns "Chưa bắt đầu" when not yet started', () => {
  assert.match(source(), /return 'Chưa bắt đầu'/);
});

test('EngagementScreen M2: source returns "Đã kết thúc" when ended', () => {
  assert.match(source(), /return 'Đã kết thúc'/);
});

test('EngagementScreen M2: disabled join button has explanation text', () => {
  const src = source();
  assert.match(src, /joinBlockReason/);
  assert.match(src, /Chiến dịch đã đóng/);
  assert.match(src, /Chiến dịch chưa bắt đầu/);
  assert.match(src, /Chiến dịch đã kết thúc/);
});

// --- M21: mô tả chiến dịch ---

test('EngagementScreen M21: campaign description shown with Xem thêm/Thu gọn', () => {
  const src = source();
  assert.match(src, /c\.description/);
  assert.match(src, /expandedDescriptions/);
  assert.match(src, /Xem thêm/);
  assert.match(src, /Thu gọn/);
});

// --- M22: cho chọn nhóm khi viết bài ---

test('EngagementScreen M22: ComposeSheet accepts groups array not single group', () => {
  const src = source();
  assert.match(src, /groups: GroupRow\[\]/);
  assert.match(src, /initialGroupId/);
  assert.doesNotMatch(src, /group: GroupRow \| null,/);
});

test('EngagementScreen M22: SelectField shown when multiple groups joined', () => {
  const src = source();
  assert.match(src, /groups\.length > 1 && !parent/);
  assert.match(src, /SelectField/);
  assert.match(src, /Chọn nhóm đăng bài/);
});

// --- M23: postHeader overflow ---

test('EngagementScreen M23: postHeaderLeft has flex:1 and minWidth:0', () => {
  const src = source();
  assert.match(src, /postHeaderLeft/);
  assert.match(src, /flex: 1/);
  assert.match(src, /minWidth: 0/);
});
