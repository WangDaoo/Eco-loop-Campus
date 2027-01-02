import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const read = (...path: string[]) => readFileSync(join(__dirname, ...path), 'utf8');

test('Sheet reports when it has fully closed on both platforms', () => {
  const source = read('Sheet.tsx');
  // iPhone: the native signal. Android has none, so the visible flag is used there, and only there.
  assert.match(source, /<Modal [^>]*onDismiss=\{onClosed\}/);
  assert.match(source, /if \(Platform\.OS !== 'ios' && wasVisible\.current && !visible\) onClosed\?\.\(\);/);
});

test('A window that follows a sheet opens only after the sheet has closed', () => {
  const scanner = read('..', 'screens', 'ScannerScreen.tsx');
  assert.match(scanner, /onPress=\{\(\) => \{ typedCodeRef\.current = manualQrToken; setManualSheetVisible\(false\); \}\}/);
  assert.match(scanner, /onClosed=\{loadTypedCode\}/);
  assert.doesNotMatch(scanner, /setManualSheetVisible\(false\); void runQrLoad/);

  const history = read('..', 'screens', 'HistoryScreen.tsx');
  assert.match(history, /appealSubmissionIdRef\.current = selectedSubmission\.id;\s*setSelectedSubmission\(null\);/);
  assert.match(history, /onClosed=\{openAppeal\}/);
  assert.match(history, /if \(submissionId\) navigation\.navigate\('DailyTools', \{ submissionId \}\);/);
});

test('Number pads get a Done bar on iPhone without changing Android', () => {
  const source = read('AppText.tsx');
  assert.match(source, /Platform\.OS === 'ios' && NUMBER_PADS\.includes\(props\.keyboardType\)/);
  // After the caller's props: a phone field that asks for "next" still gets the bar.
  assert.match(source, /\{\.\.\.props\}\s*returnKeyType=\{needsDoneBar \? 'done' : props\.returnKeyType\}/);
});

test('Password recovery lets people correct the email without a hardware back button', () => {
  const source = read('PasswordRecoveryForm.tsx');
  assert.match(source, /<AppButton title="Sửa email"[^>]*onPress=\{editEmail\}/);
  assert.match(source, /if \(step === 'reset'\) \{\s*editEmail\(\);/);
});
