import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

function source() {
  return readFileSync(join(__dirname, 'DailyToolsScreen.tsx'), 'utf8');
}

// --- Hành vi cốt lõi ---

test('DailyToolsScreen: title is "Hộp thư"', () => {
  assert.match(source(), /title="Hộp thư"/);
});

test('DailyToolsScreen: uses SegmentedControl with three segments', () => {
  const src = source();
  assert.match(src, /SegmentedControl/);
  assert.match(src, /'notifications'/);
  assert.match(src, /'exchange'/);
  assert.match(src, /'drafts'/);
  assert.match(src, /Thông báo/);
  assert.match(src, /Trao đổi/);
  assert.match(src, /Bản nháp/);
});

test('DailyToolsScreen: uses Screen with title prop (no manual back button)', () => {
  const src = source();
  assert.match(src, /<Screen\b[^>]*title="Hộp thư"/);
  // Không tự đặt nút quay lại
  assert.doesNotMatch(src, /title="Quay lại"/);
});

test('DailyToolsScreen: does not use legacy colors', () => {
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

test('DailyToolsScreen: does not use Text/TextInput from react-native directly', () => {
  const src = source();
  assert.doesNotMatch(src, /from 'react-native'[^;]*\bText\b/);
  assert.doesNotMatch(src, /from 'react-native'[^;]*\bTextInput\b/);
});

test('DailyToolsScreen: mergeInbox keeps older notifications', () => {
  const src = source();
  assert.match(src, /mergeInbox/);
  assert.match(src, /freshIds/);
  assert.match(src, /filter.*freshIds\.has/);
});

test('DailyToolsScreen: active guard prevents setState after unmount', () => {
  const src = source();
  assert.match(src, /isMountedRef/);
  assert.match(src, /isMountedRef\.current/);
});

test('DailyToolsScreen: active guard checks userIdRef to prevent stale state after account change', () => {
  const src = source();
  assert.match(src, /userIdRef/);
  assert.match(src, /userIdRef\.current === currentUser\.id/);
});

test('DailyToolsScreen: poll only runs while screen is focused', () => {
  const src = source();
  assert.match(src, /useIsFocused/);
  assert.match(src, /isFocused/);
});

test('DailyToolsScreen: 10-second poll interval', () => {
  assert.match(source(), /10000/);
});

test('DailyToolsScreen: poll error does not overwrite action error', () => {
  const src = source();
  // Reload after action silently ignores errors
  assert.match(src, /reloadAfterAction/);
  // actionError and pollError are separate states
  assert.match(src, /setActionError/);
  assert.match(src, /setPollError/);
});

test('DailyToolsScreen: push permission row shown only when not granted', () => {
  const src = source();
  assert.match(src, /pushAllowed === false/);
  assert.match(src, /enablePushNotifications/);
});

test('DailyToolsScreen: notifications use ListGroup/ListRow', () => {
  const src = source();
  assert.match(src, /ListGroup/);
  assert.match(src, /ListRow/);
});

test('DailyToolsScreen: unread dot on notification rows', () => {
  const src = source();
  assert.match(src, /unreadDot/);
  assert.match(src, /readAt/);
});

test('DailyToolsScreen: "Xem thông báo cũ hơn" at end', () => {
  assert.match(source(), /Xem thông báo cũ hơn/);
});

test('DailyToolsScreen: ownership check for appeal (userId === currentUser.id)', () => {
  const src = source();
  assert.match(src, /s\.userId === currentUser\.id/);
});

test('DailyToolsScreen: appeal form describes submission in words, not raw id', () => {
  const src = source();
  // Uses wasteType, quantity, station, date — not raw ID in subtitle
  assert.match(src, /getWasteTypeDisplayName/);
  assert.match(src, /getWasteUnitDisplayLabel/);
  assert.match(src, /station/);
  // The appeal subtitle does not show raw id
  assert.doesNotMatch(src, /Khiếu nại lượt gửi \{selected\.id\}/);
});

test('DailyToolsScreen: draft rows show station name, not raw binId', () => {
  const src = source();
  assert.match(src, /getStationName/);
  assert.doesNotMatch(src, /Trạm \$\{input\.binId\}/);
});

test('DailyToolsScreen: draft delete requires Alert confirmation', () => {
  const src = source();
  assert.match(src, /Alert\.alert/);
  assert.match(src, /style: 'destructive'/);
});

test('DailyToolsScreen: showQr rule is preserved exactly', () => {
  const src = source();
  assert.match(src, /item\.kind === 'submission'/);
  assert.match(src, /item\.state === 'sent'/);
  assert.match(src, /status === 'CREATED'/);
  assert.match(src, /new Date\(expires\)\.getTime\(\) > now/);
});

test('DailyToolsScreen: "Gửi tất cả" only when waiting drafts exist', () => {
  const src = source();
  assert.match(src, /waitingDrafts/);
  assert.match(src, /waitingDrafts\.length > 0/);
  assert.match(src, /Gửi tất cả/);
});

test('DailyToolsScreen: exchange segment shows feedback threads and appeals together', () => {
  const src = source();
  assert.match(src, /myFeedbacks/);
  assert.match(src, /myAppeals/);
});

test('DailyToolsScreen: Sheet used for thread and appeal', () => {
  assert.match(source(), /Sheet/);
});

test('DailyToolsScreen: does not use raw Text or TextInput from react-native', () => {
  const src = source();
  // Checks imports are not from react-native
  const rnImport = src.match(/import\s+\{([^}]+)\}\s+from\s+'react-native'/g) ?? [];
  for (const imp of rnImport) {
    assert.doesNotMatch(imp, /\bText\b/);
    assert.doesNotMatch(imp, /\bTextInput\b/);
  }
});

test('DailyToolsScreen: uses Badge component for draft state', () => {
  const src = source();
  assert.match(src, /Badge/);
  assert.match(src, /DRAFT_TONE/);
});

test('DailyToolsScreen: empty state for each segment', () => {
  const src = source();
  assert.match(src, /EmptyState/);
  assert.match(src, /Chưa có thông báo/);
  assert.match(src, /Chưa có trao đổi/);
  assert.match(src, /"Gửi rác"/);
});

test('DailyToolsScreen: data uses local types not Row<any>', () => {
  const src = source();
  assert.doesNotMatch(src, /type Row = Record<string, any>/);
  assert.match(src, /type NotificationRow/);
  assert.match(src, /type AppealRow/);
  assert.match(src, /type FeedbackMessageRow/);
});

test('DailyToolsScreen: an exchange opens with what the student wrote', () => {
  const src = readFileSync(join(__dirname, 'DailyToolsScreen.tsx'), 'utf8');
  const sent = src.indexOf('{feedback.message}');
  assert.ok(sent > -1);
  assert.ok(sent < src.indexOf('{feedback.adminNote}'));
});

test('DailyToolsScreen: a double tap sends one message and one appeal', () => {
  const src = source();
  assert.match(src, /if \(busyRef\.current \|\| !text\.trim\(\)\) return;\s*busyRef\.current = true;/);
  assert.match(src, /if \(busyRef\.current \|\| !submission \|\| !text\.trim\(\)\) return;\s*busyRef\.current = true;/);
  assert.equal(src.match(/finally \{\s*busyRef\.current = false;/g)?.length, 2);
});

// --- M11: xóa pollError khi refresh thành công ---

test('DailyToolsScreen M11: success refresh clears pollError', () => {
  const src = source();
  // setPollError('') phải nằm trong cùng nhánh then với mergeInbox
  assert.match(src, /mergeInbox[\s\S]{1,200}setPollError\(''\)/);
});

// --- M12: adminNote hiện đúng chỗ ---

test('DailyToolsScreen M12: adminNote shown unless same-text admin message exists', () => {
  const src = source();
  assert.match(src, /feedback\.adminNote/);
  assert.match(src, /messages\.some[\s\S]*?authorRole === 'admin'[\s\S]*?message === feedback\.adminNote/);
});

// --- M13: điều hướng từ thông báo ---

test('DailyToolsScreen M13: getNotificationNavigate maps resource types to routes', () => {
  const src = source();
  assert.match(src, /getNotificationNavigate/);
  assert.match(src, /recycling_submissions/);
  assert.match(src, /reward_redemption_batches/);
  assert.match(src, /submission_appeals/);
  // Thông báo ca trực mở đúng tab Ca trực, không mở phần Phản hồi.
  assert.match(src, /currentUser\.role !== 'volunteer'\) return undefined;\s*return \(\) => navigation\.navigate\('MainTabs', \{ screen: 'Duty' \}\)/);
});

test('DailyToolsScreen M13: chevron shown only when navigate target exists', () => {
  const src = source();
  assert.match(src, /chevron=\{hasTarget\}/);
});

test('DailyToolsScreen M13: unread dot placeholder keeps space when read', () => {
  const src = source();
  assert.match(src, /unreadDotPlaceholder/);
});

// --- M19: appeal sheet mở một lần ---

test('DailyToolsScreen M19: appeal sheet opens once per submissionId via ref', () => {
  const src = source();
  assert.match(src, /lastOpenedAppealIdRef/);
  assert.match(src, /openKey = `\$\{currentUser\.id\}:\$\{submissionId \?\? ''\}`/);
  assert.match(src, /lastOpenedAppealIdRef\.current !== openKey/);
  assert.match(src, /lastOpenedAppealIdRef\.current = openKey/);
});

// --- M20: appeal row hiện thông tin lượt gửi ---

test('DailyToolsScreen M20: appeal rows look up related submission', () => {
  const src = source();
  assert.match(src, /a\.submissionId/);
  assert.match(src, /submissions\.find[\s\S]*?a\.submissionId/);
  assert.match(src, /appealMeta/);
});
