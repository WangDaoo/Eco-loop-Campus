import assert from 'node:assert/strict';
import test from 'node:test';
import {
  canVolunteerActOnSubmission,
  displaySubmissionStatus,
  findPendingByShortCode,
  getPendingDutySubmissions,
  isSubmissionQrExpired,
  isWaitingForVolunteer,
  rewardHandoverMessage,
  submissionShortCode
} from './scannerFlow';

const now = new Date('2026-11-26T08:00:00.000Z');
const later = new Date('2026-11-26T08:30:00.000Z');
const earlier = new Date('2026-11-26T07:30:00.000Z');

const base = { binId: 'st-1', verifiedBy: undefined as string | undefined };

test('QR expiry compares the expiry time with now', () => {
  assert.equal(isSubmissionQrExpired({ expiredAt: earlier }, now), true);
  assert.equal(isSubmissionQrExpired({ expiredAt: now }, now), true);
  assert.equal(isSubmissionQrExpired({ expiredAt: later }, now), false);
});

test('duty pending list hides expired CREATED codes but keeps scanned reviews', () => {
  const items = [
    { ...base, id: 'fresh', status: 'CREATED' as const, expiredAt: later },
    { ...base, id: 'stale', status: 'CREATED' as const, expiredAt: earlier },
    { ...base, id: 'scanned', status: 'QR_SCANNED' as const, expiredAt: earlier, verifiedBy: 'vol-1' },
    { ...base, id: 'done', status: 'POINT_CONFIRMED' as const, expiredAt: later },
    { ...base, id: 'other-station', binId: 'st-2', status: 'CREATED' as const, expiredAt: later }
  ];
  assert.deepEqual(
    getPendingDutySubmissions(items, 'st-1', now).map(item => item.id),
    ['fresh', 'scanned']
  );
  assert.deepEqual(getPendingDutySubmissions(items, '', now), []);
});

test('only the volunteer who scanned the QR (or an admin) can act on it', () => {
  assert.equal(canVolunteerActOnSubmission({ verifiedBy: 'vol-1' }, { id: 'vol-1', role: 'volunteer' }), true);
  assert.equal(canVolunteerActOnSubmission({ verifiedBy: 'vol-1' }, { id: 'vol-2', role: 'volunteer' }), false);
  assert.equal(canVolunteerActOnSubmission({ verifiedBy: 'vol-1' }, { id: 'admin-1', role: 'admin' }), true);
  assert.equal(canVolunteerActOnSubmission({ verifiedBy: undefined }, { id: 'vol-2', role: 'volunteer' }), true);
});

test('the short code is the tail of the QR token', () => {
  assert.equal(submissionShortCode('ECL-SUB-20261227092405-334475'), '334475');
  assert.equal(submissionShortCode('ecl-sub-utehy-202609010801-001'), '801001');
});

test('a short code opens the one matching submission waiting at this station', () => {
  const items = [
    { ...base, id: 'fresh', status: 'CREATED' as const, expiredAt: later, qrToken: 'ECL-SUB-20261126080000-334475' },
    { ...base, id: 'stale', status: 'CREATED' as const, expiredAt: earlier, qrToken: 'ECL-SUB-20261126070000-111111' },
    { ...base, id: 'elsewhere', binId: 'st-2', status: 'CREATED' as const, expiredAt: later, qrToken: 'ECL-SUB-20261126080000-222222' }
  ];
  assert.equal(findPendingByShortCode(items, 'st-1', ' 334475 ', now)?.id, 'fresh');
  assert.equal(findPendingByShortCode(items, 'st-1', '111111', now), undefined);
  assert.equal(findPendingByShortCode(items, 'st-1', '222222', now), undefined);
  assert.equal(findPendingByShortCode(items, 'st-1', '4475', now), undefined);
  assert.equal(findPendingByShortCode([...items, { ...items[0], id: 'twin' }], 'st-1', '334475', now), undefined);
});

test('an unscanned code past its deadline is shown as expired, a scanned one is not', () => {
  assert.equal(displaySubmissionStatus({ status: 'CREATED', expiredAt: earlier }, now), 'EXPIRED');
  assert.equal(displaySubmissionStatus({ status: 'CREATED', expiredAt: later }, now), 'CREATED');
  assert.equal(displaySubmissionStatus({ status: 'QR_SCANNED', expiredAt: earlier }, now), 'QR_SCANNED');
});

test('a submission waits for the volunteer until it is decided or its unscanned code runs out', () => {
  assert.equal(isWaitingForVolunteer({ status: 'CREATED', expiredAt: later }, now), true);
  assert.equal(isWaitingForVolunteer({ status: 'QR_SCANNED', expiredAt: earlier }, now), true);
  assert.equal(isWaitingForVolunteer({ status: 'CREATED', expiredAt: earlier }, now), false);
  assert.equal(isWaitingForVolunteer({ status: 'PENDING_REVIEW', expiredAt: later }, now), false);
  assert.equal(isWaitingForVolunteer({ status: 'POINT_CONFIRMED', expiredAt: later }, now), false);
});

test('reward scan tells the volunteer what to hand over and to whom', () => {
  assert.equal(
    rewardHandoverMessage({ pointsSpent: 1240, studentName: 'Lê Minh', items: [{ title: 'Huy hiệu', quantity: 2 }, { title: 'Sổ tay', quantity: 1 }] }),
    'Trao cho Lê Minh: Huy hiệu (2), Sổ tay (1).\nĐã trừ 1.240 điểm.'
  );
});

test('reward scan message still works when the server sends no gift list', () => {
  assert.equal(rewardHandoverMessage({}), 'Điểm đã được trừ. Yêu cầu đổi thưởng đã được xác nhận.');
  assert.equal(rewardHandoverMessage({ pointsSpent: 60, items: [] }), 'Đã trừ 60 điểm. Yêu cầu đổi thưởng đã được xác nhận.');
});
