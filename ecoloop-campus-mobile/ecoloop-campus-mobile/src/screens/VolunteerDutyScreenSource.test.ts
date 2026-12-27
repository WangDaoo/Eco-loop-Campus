import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const source = readFileSync(join(__dirname, 'VolunteerDutyScreen.tsx'), 'utf8');

test('VolunteerDutyScreen renders recent QR scan logs from context', () => {
  assert.match(source, /qrScanLogs/);
  assert.match(source, /Lượt quét gần đây/);
  assert.match(source, /scannedAt/);
});

test('VolunteerDutyScreen keeps Vietnamese UI text readable', () => {
  assert.doesNotMatch(source, /Há»|Háº|Ä|Ä‘|ChÆ|tráº|viÃªn|quÃ©t|gian láº­n|khÃ´ng/);
  assert.match(source, /Ca trực tình nguyện viên/);
  assert.match(source, /Hợp lệ/);
  assert.match(source, /Nghi gian lận/);
});

test('VolunteerDutyScreen uses assigned shifts, hides expired codes and explains what to do next', () => {
  assert.match(source, /getPendingDutySubmissions\(\s*submissions,\s*dutyStationId,?\s*\)/);
  assert.match(source, /transitionDutyShift\(shift\.id, "check-in"\)/);
  assert.match(source, /isStationAcceptingWaste\(selectedStation\)/);
  assert.match(source, /Check-in ca được phân công/);
  assert.doesNotMatch(source, /setDutyStation\(station\.id\)/);
});

test('VolunteerDutyScreen names the waste and its short code instead of the raw QR token', () => {
  assert.doesNotMatch(source, /title=\{(item|log)\.qrToken\}/);
  assert.match(source, /submissionShortCode\(item\.qrToken\)/);
  assert.match(source, /formatTimeRange\(shift\.startsAt, shift\.endsAt\)/);
});

test('tapping a waiting submission on the duty screen opens that submission, not just the scanner tab', () => {
  assert.match(source, /navigate\('Scanner', \{ submissionId: item\.id \}\)/);
  const scanner = readFileSync(join(__dirname, 'ScannerScreen.tsx'), 'utf8');
  assert.match(scanner, /item\.id === requestedSubmissionId/);
  assert.match(scanner, /setParams\(\{ submissionId: undefined \}/);
});

test('the duty screen and the scanner do not claim there is no shift while data is still loading', () => {
  assert.match(source, /hasLoadedData \? 'Chưa được phân công ca trực\.'/);
  const scanner = readFileSync(join(__dirname, 'ScannerScreen.tsx'), 'utf8');
  assert.match(scanner, /!dutyStationId && !hasLoadedData \?/);
});
