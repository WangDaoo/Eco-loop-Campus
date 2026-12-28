import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'CustomTabBar.tsx'), 'utf8');

test('CustomTabBar uses safe area insets and stable press targets', () => {
  assert.match(source, /useSafeAreaInsets/);
  assert.match(source, /BOTTOM_TAB_BAR_HEIGHT/);
  assert.match(source, /const bottomPadding\s*=\s*insets\.bottom/);
  assert.match(source, /Pressable/);
  assert.match(source, /hitSlop/);
  assert.match(source, /navItem:\s*\{[^}]*flex:\s*1,[^}]*height:\s*'100%'/s);
  assert.doesNotMatch(source, /maxWidth:\s*400/);
  assert.doesNotMatch(source, /Math\.max\(insets\.bottom,\s*10\)\s*\+\s*8/);
  assert.doesNotMatch(source, /TouchableOpacity/);
});

test('CustomTabBar stays docked: nothing floats above the bar or overlaps page content', () => {
  assert.doesNotMatch(source, /FLOATING_TAB_BAR_TOP_GAP/);
  assert.doesNotMatch(source, /centerButton|centerItemWrapper|centerLabel/);
  assert.doesNotMatch(source, /position:\s*'absolute'/);
  assert.doesNotMatch(source, /(?:top|marginTop):\s*-[0-9]/);
});

test('CustomTabBar separates from the page by its coral color, not a shadow or rounded corners', () => {
  assert.match(source, /container:\s*\{[^}]*backgroundColor:\s*colors\.nav,/s);
  assert.doesNotMatch(source, /shadow|elevation/);
  assert.doesNotMatch(source, /borderTop(?:Left|Right)Radius/);
});

test('CustomTabBar paints the safe area below the bar with the same color as the bar', () => {
  assert.match(source, /container:\s*\{[^}]*backgroundColor:\s*colors\.nav,/s);
  assert.match(source, /navBar:\s*\{[^}]*backgroundColor:\s*colors\.nav,/s);
});

test('CustomTabBar marks the open tab for screen readers as well as by color', () => {
  assert.match(source, /accessibilityRole="tab"/);
  assert.match(source, /accessibilityState=\{\{ selected: isFocused \}\}/);
  assert.match(source, /isFocused && styles\.iconWrapperActive/);
  assert.match(source, /isFocused && styles\.navLabelActive/);
});

test('CustomTabBar M35: limits font scaling on labels so they fit at 360dp/130% system text', () => {
  assert.match(source, /maxFontSizeMultiplier/);
  assert.match(source, /adjustsFontSizeToFit/);
  assert.match(source, /minimumFontScale/);
});
