import assert from 'node:assert/strict';
import test from 'node:test';
import { WasteType } from '../types';
import { getRiskReasonText, getSubmissionStatusLabel, getSubmissionStatusTone, getVolunteerSubmissionStatusLabel, getWasteTypeDisplayName, getWasteUnitDisplayLabel, isSubmissionQrActive } from './submissionPresentation';

test('hides submission QR after the submission is finalized', () => {
  assert.equal(isSubmissionQrActive('CREATED'), true);
  assert.equal(isSubmissionQrActive('QR_SCANNED'), true);
  assert.equal(isSubmissionQrActive('PENDING_REVIEW'), false);
  assert.equal(isSubmissionQrActive('POINT_CONFIRMED'), false);
  assert.equal(isSubmissionQrActive('REJECTED'), false);
});

const wasteTypes: WasteType[] = [
  { id: 'plastic-pet', name: 'Nhựa PET', unit: 'kg', pointPerUnit: 10, recycleMethod: '', status: 'active' }
];

test('tells volunteers whether a code was scanned instead of naming them as the one to wait for', () => {
  assert.equal(getVolunteerSubmissionStatusLabel('CREATED'), 'Chưa quét');
  assert.equal(getVolunteerSubmissionStatusLabel('QR_SCANNED'), 'Đã quét QR');
});

test('maps recycling submission statuses to Vietnamese labels', () => {
  assert.equal(getSubmissionStatusLabel('CREATED'), 'Chờ tình nguyện viên');
  assert.equal(getSubmissionStatusLabel('QR_SCANNED'), 'Đã quét QR');
  assert.equal(getSubmissionStatusLabel('ACCEPTED'), 'Đã tiếp nhận');
  assert.equal(getSubmissionStatusLabel('REJECTED'), 'Từ chối');
  assert.equal(getSubmissionStatusLabel('PENDING_REVIEW'), 'Chờ kiểm tra');
  assert.equal(getSubmissionStatusLabel('POINT_PENDING'), 'Chờ cộng điểm');
  assert.equal(getSubmissionStatusLabel('POINT_CONFIRMED'), 'Đã cộng điểm');
  assert.equal(getSubmissionStatusLabel('EXPIRED'), 'Hết hạn');
  assert.equal(getSubmissionStatusLabel('LOCKED'), 'Đã khóa');
});

test('maps recycling submission statuses to UI tones', () => {
  assert.equal(getSubmissionStatusTone('CREATED'), 'warning');
  assert.equal(getSubmissionStatusTone('QR_SCANNED'), 'info');
  assert.equal(getSubmissionStatusTone('POINT_CONFIRMED'), 'success');
  assert.equal(getSubmissionStatusTone('REJECTED'), 'danger');
  assert.equal(getSubmissionStatusTone('EXPIRED'), 'danger');
});

test('maps legacy waste type ids to current Vietnamese labels', () => {
  assert.equal(getWasteTypeDisplayName(wasteTypes, 'plastic-bottle'), 'Nhựa PET');
  assert.equal(getWasteTypeDisplayName(wasteTypes, 'plastic-pet'), 'Nhựa PET');
});

test('normalizes common unaccented waste type names from Supabase for mobile display', () => {
  const liveRows: WasteType[] = [
    { id: 'plastic-bottle', name: 'Chai nhua', unit: 'item', pointPerUnit: 10, recycleMethod: '', status: 'active' },
    { id: 'paper', name: 'Giay sach', unit: 'kg', pointPerUnit: 40, recycleMethod: '', status: 'active' },
    { id: 'metal-can', name: 'Lon kim loai', unit: 'item', pointPerUnit: 12, recycleMethod: '', status: 'active' },
    { id: 'organic', name: 'Rac huu co', unit: 'kg', pointPerUnit: 20, recycleMethod: '', status: 'active' }
  ];

  assert.equal(getWasteTypeDisplayName(liveRows, 'plastic-bottle'), 'Chai nhựa');
  assert.equal(getWasteTypeDisplayName(liveRows, 'paper'), 'Giấy sạch');
  assert.equal(getWasteTypeDisplayName(liveRows, 'metal-can'), 'Lon kim loại');
  assert.equal(getWasteTypeDisplayName(liveRows, 'organic'), 'Rác hữu cơ');
});

test('shows the name set in the catalogue, also for built-in waste types', () => {
  const renamed: WasteType[] = [
    { id: 'paper', name: 'Giấy in một mặt', unit: 'kg', pointPerUnit: 12, recycleMethod: '', status: 'active' },
    { id: 'glass', name: 'Chai lọ', unit: 'item', pointPerUnit: 7, recycleMethod: '', status: 'active' }
  ];

  assert.equal(getWasteTypeDisplayName(renamed, 'paper'), 'Giấy in một mặt');
  assert.equal(getWasteTypeDisplayName(renamed, 'glass'), 'Chai lọ');
  assert.equal(getWasteTypeDisplayName([], 'paper'), 'Giấy sạch');
});

test('localizes waste units for mobile cards', () => {
  assert.equal(getWasteUnitDisplayLabel('item'), 'cái');
  assert.equal(getWasteUnitDisplayLabel('kg'), 'kg');
  assert.equal(getWasteUnitDisplayLabel('g'), 'g');
});

test('risk reasons read as a sentence, never as raw codes', () => {
  assert.equal(getRiskReasonText(['QUANTITY_LIMIT', 'DUPLICATE_IMAGE']), 'Số lượng vượt ngưỡng, ảnh đã dùng cho lượt khác.');
  assert.equal(getRiskReasonText(['SOMETHING_NEW']), 'Dấu hiệu bất thường.');
  assert.equal(getRiskReasonText([]), '');
  assert.equal(getRiskReasonText(undefined), '');
});
