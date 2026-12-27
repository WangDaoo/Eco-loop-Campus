import assert from 'node:assert/strict';
import test from 'node:test';
import { formatDate, formatDateTime, formatShortDateTime, formatTimeRange } from './dateLabels';

const moment = new Date(2026, 0, 5, 7, 3, 59);

test('writes dates with slashes and two digits, without seconds', () => {
  assert.equal(formatDate(moment), '05/01/2026');
  assert.equal(formatDateTime(moment), '07:03 05/01/2026');
  assert.equal(formatShortDateTime(moment), '07:03 05/01');
});

test('accepts the ISO strings the API returns', () => {
  assert.equal(formatDateTime(moment.toISOString()), formatDateTime(moment));
});

test('an unreadable date shows nothing instead of "Invalid Date"', () => {
  assert.equal(formatDate('không rõ'), '');
  assert.equal(formatDateTime(''), '');
  assert.equal(formatShortDateTime(new Date(Number.NaN)), '');
});

test('a shift within one day writes the date once', () => {
  assert.equal(formatTimeRange(new Date(2026, 11, 27, 15, 20), new Date(2026, 11, 27, 20, 20)), '15:20 – 20:20, 27/12');
});

test('a shift that crosses midnight keeps both dates', () => {
  assert.equal(formatTimeRange(new Date(2026, 11, 27, 22, 0), new Date(2026, 11, 28, 2, 0)), '22:00 27/12 – 02:00 28/12');
  assert.equal(formatTimeRange('không rõ', new Date(2026, 11, 28, 2, 0)), '02:00 28/12');
});
