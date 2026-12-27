import assert from 'node:assert/strict';
import test from 'node:test';
import { fontFamilies, resolveFontFamily, typeScale } from './typography';

test('resolveFontFamily maps every weight to a bundled Be Vietnam Pro file', () => {
  assert.equal(resolveFontFamily(), fontFamilies.regular);
  assert.equal(resolveFontFamily('normal'), fontFamilies.regular);
  assert.equal(resolveFontFamily('500'), fontFamilies.medium);
  assert.equal(resolveFontFamily('600'), fontFamilies.semibold);
  assert.equal(resolveFontFamily('bold'), fontFamilies.bold);
  assert.equal(resolveFontFamily('900'), fontFamilies.bold);
});

test('type scale leaves room for stacked Vietnamese diacritics', () => {
  for (const [name, style] of Object.entries(typeScale)) {
    assert.ok(style.lineHeight / style.fontSize >= 1.3, `${name} is too tight`);
  }
});
