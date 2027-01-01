import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const read = (...parts: string[]) => readFileSync(join(__dirname, '..', ...parts), 'utf8');
const source = read('components', 'RemoteImage.tsx');

test('RemoteImage draws SVG pictures itself because Image cannot read them', () => {
  const pattern = source.match(/return (\/.*\/i)\.test\(uri/)?.[1];
  assert.ok(pattern);
  const isSvg = new RegExp(pattern.slice(1, -2), 'i');
  assert.ok(isSvg.test('http://host/uploads/proofs/utehy-proof-001.svg'));
  assert.ok(isSvg.test('http://host/a.SVG?v=2'));
  assert.ok(!isSvg.test('http://host/uploads/proofs/2027-01-02/anh.jpg'));
  assert.match(source, /if \(isSvgUri\(uri\)\)[\s\S]*<CachedSvg/);
});

test('Proof pictures from the server go through RemoteImage on every screen that shows them', () => {
  const history = read('screens', 'HistoryScreen.tsx');
  const scanner = read('screens', 'ScannerScreen.tsx');
  assert.equal(history.match(/<RemoteImage\b/g)?.length, 2);
  assert.match(history, /uri=\{proofPreviewRecord\.imageUrl\}[\s\S]*?resizeMode="contain"/);
  assert.doesNotMatch(history, /<Image\b/);
  assert.match(scanner, /<RemoteImage uri=\{selectedSubmission\.proofImage\.imageUrl\}/);
});
