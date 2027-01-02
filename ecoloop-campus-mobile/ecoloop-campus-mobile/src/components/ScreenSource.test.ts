import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { BOTTOM_TAB_BAR_HEIGHT, DEFAULT_BOTTOM_CLEARANCE } from './layoutMetrics';

const source = readFileSync(join(__dirname, 'Screen.tsx'), 'utf8');

test('Screen respects device safe areas without reserving the docked tab bar twice', () => {
  assert.match(source, /useSafeAreaInsets/);
  assert.match(source, /topInset=\{insets\.top\}/);
  assert.match(source, /insideTabs = useContext\(BottomTabBarHeightContext\) !== undefined/);
  assert.match(source, /bottomInset = insideTabs \|\| footer \? 0 : insets\.bottom/);
  // Thanh tab nằm trong bố cục (không nổi), nên khoảng đệm cuối trang nhỏ hơn chiều cao thanh.
  assert.ok(DEFAULT_BOTTOM_CLEARANCE >= 16 && DEFAULT_BOTTOM_CLEARANCE < BOTTOM_TAB_BAR_HEIGHT);
  assert.doesNotMatch(source, /paddingBottom:\s*220/);
});

test('Screen keeps computed bottom clearance after caller content styles', () => {
  assert.match(
    source,
    /contentContainerStyle=\{\[styles\.scrollContent,\s*contentContainerStyle,\s*\{ paddingBottom: bottomPadding \}\]\}/
  );
});

test('Screen lets gesture-heavy children temporarily disable page scrolling', () => {
  assert.match(source, /scrollEnabled\?: boolean/);
  assert.match(source, /scrollEnabled = true/);
  assert.match(source, /<ScrollView[\s\S]*scrollEnabled=\{scrollEnabled\}/);
});

test('Screen gives pushed pages a back button and signed-in pages pull to refresh', () => {
  assert.match(source, /label="Quay lại"[^>]*onPress=\{\(\) => navigation\.goBack\(\)\}/);
  assert.match(source, /state\.type === 'stack' && state\.routes\.findIndex\(item => item\.key === route\.key\) > 0/);
  assert.match(source, /isAuthenticated && refreshable \? \(\s*<RefreshControl/);
});

test('Screen surfaces sync errors once, with a retry, instead of each page doing it', () => {
  assert.match(source, /isAuthenticated \? <SyncStatusBadge syncSource=\{syncSource\} syncError=\{syncError\} onRetry=\{refresh\} \/> : null/);
});

test('Screen keeps the first tap on a button while the keyboard is open', () => {
  assert.match(source, /keyboardShouldPersistTaps="handled"/);
});

test('Dragging a page closes the iPhone keyboard so the fixed footer button is reachable again', () => {
  assert.match(source, /automaticallyAdjustKeyboardInsets/);
  assert.match(source, /keyboardDismissMode=\{Platform\.OS === 'ios' \? 'on-drag' : 'none'\}/);
});
