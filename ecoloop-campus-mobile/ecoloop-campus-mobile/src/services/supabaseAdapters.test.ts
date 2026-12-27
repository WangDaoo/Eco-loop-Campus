import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyRealtimeChange,
  attachProofImagesToSubmissions,
  buildSubmissionDraft,
  mapBinRow,
  mapMissionRow,
  mapPointHistoryRow,
  mapPredictionRow,
  mapProofImageRow,
  mapQrScanLogRow,
  mapAvatarPresetRow,
  mapRewardRow,
  mapUserMissionRow,
  mergeMissionProgress,
  mapSubmissionRow,
  mapUserRow,
  toUserRow
} from './supabaseAdapters';

test('maps HYUTE faculty-only student profile fields from backend aliases', () => {
  const profile = mapUserRow({
    id: 'student-1', role: 'student', status: 'active',
    studentCode: 'SV20260001', facultyCode: 'information-technology',
    facultyName: 'Khoa Công nghệ thông tin', phoneNumber: '0912345678',
    profileCompleted: true, requiresProfileCompletion: false,
  });

  assert.equal(profile.studentCode, 'SV20260001');
  assert.equal(profile.facultyCode, 'information-technology');
  assert.equal(profile.facultyName, 'Khoa Công nghệ thông tin');
  assert.equal(profile.phoneNumber, '0912345678');
  assert.equal(profile.requiresProfileCompletion, false);
});

test('maps existing Supabase rows into mobile domain models', () => {
  assert.deepEqual(
    mapUserRow({ id: 'student-1', name: 'Mai', email: 'mai@school.edu.vn', role: 'student', group: 'CNTT', points: '42', status: 'active' }),
    { id: 'student-1', name: 'Mai', email: 'mai@school.edu.vn', role: 'student', group: 'CNTT', points: 42, status: 'active' }
  );

  assert.deepEqual(
    mapBinRow({
      id: 'BIN-01',
      name: 'Tram E1',
      bin_group: 'Tai che',
      location: 'Sanh E1',
      building: 'E1',
      floor: '1',
      qr_code: 'ECL-ST-STATION-E1',
      status: 'active',
      capacity: '86',
      map_x: 51.5,
      map_y: 24.25
    }),
    {
      id: 'BIN-01',
      name: 'Tram E1',
      binGroup: 'Tai che',
      location: 'Sanh E1',
      building: 'E1',
      floor: '1',
      qrCode: 'ECL-ST-STATION-E1',
      status: 'open',
      capacity: 86,
      mapX: 51.5,
      mapY: 24.25
    }
  );
});

test('preserves account approval statuses for mobile authentication', () => {
  assert.equal(mapUserRow({ id: 'vol-1', role: 'volunteer', status: 'pending' }).status, 'pending');
  assert.equal(mapUserRow({ id: 'vol-2', role: 'volunteer', status: 'rejected' }).status, 'rejected');
  assert.equal(mapUserRow({ id: 'student-locked', role: 'student', status: 'locked' }).status, 'locked');
  assert.equal(mapUserRow({ id: 'student-unknown', role: 'student', status: 'archived' }).status, 'active');
});

test('maps green student badges for profile and leaderboard display', () => {
  const profile = mapUserRow({ id: 'student-green', role: 'student', badges: ['green_student'] });

  assert.deepEqual(profile.badges, ['green_student']);
  assert.equal(profile.hasGreenStudentBadge, true);
});

test('maps realtime bin rows into one backend coordinate system for mobile map', () => {
  const station = mapBinRow({
    id: 'BIN-RT',
    name: 'Trạm realtime',
    bin_group: 'Tái chế',
    location: 'Sảnh E1',
    building: 'E1',
    floor: '1',
    qr_code: 'ECL-ST-QR-RT',
    status: 'active',
    capacity: 130,
    map_x: 120,
    map_y: -10
  });

  assert.equal(station.status, 'open');
  assert.equal(station.capacity, 100);
  assert.equal(station.mapX, 100);
  assert.equal(station.mapY, 0);
});

test('builds a submission draft with one-time QR token and 45 minute expiry', () => {
  const now = new Date('2026-08-02T00:00:00.000Z');
  const draft = buildSubmissionDraft({
    userId: 'student-1',
    input: { binId: 'BIN-01', wasteTypeId: 'paper', quantity: 1.5 },
    wasteType: { id: 'paper', name: 'Giay sach', unit: 'kg', pointPerUnit: 40, recycleMethod: 'Giu kho', status: 'active' },
    now,
    random: () => 0.123456
  });

  assert.equal(draft.id, 'sub-20260802000000-123456');
  assert.equal(draft.qrToken, 'ECL-SUB-20260802000000-123456');
  assert.equal(draft.status, 'CREATED');
  assert.equal(draft.unit, 'kg');
  assert.equal(draft.expiredAt.toISOString(), '2026-08-02T00:45:00.000Z');
});

test('maps submission and point history rows then applies realtime changes by id', () => {
  const submission = mapSubmissionRow({
    id: 'sub-1',
    user_id: 'student-1',
    bin_id: 'BIN-01',
    waste_type_id: 'paper',
    prediction_id: 'ai-1',
    corrected_class: 'plastic',
    corrected_waste_type_id: 'plastic',
    quantity: '2',
    unit: 'kg',
    qr_token: 'ECO-1',
    status: 'POINT_CONFIRMED',
    created_at: '2026-08-02T01:00:00.000Z',
    expired_at: '2026-08-02T01:45:00.000Z',
    verified_by: 'volunteer-1',
    verified_at: '2026-08-02T01:20:00.000Z',
    actual_quantity: '1.8',
    volunteer_note: 'Hop le'
  });

  assert.equal(submission.createdAt.toISOString(), '2026-08-02T01:00:00.000Z');
  assert.equal(submission.actualQuantity, 1.8);
  assert.equal(submission.predictionId, 'ai-1');
  assert.equal(submission.correctedClass, 'plastic');
  assert.equal(submission.correctedWasteTypeId, 'plastic');

  const point = mapPointHistoryRow({
    id: 9,
    user_id: 'student-1',
    prediction_id: 'sub-1',
    points: '72',
    action: 'Xac nhan 1.8 kg giay sach',
    created_at: '2026-08-02T01:21:00.000Z',
    source: 'volunteer_verification'
  });

  assert.deepEqual(point, {
    id: '9',
    userId: 'student-1',
    submissionId: 'sub-1',
    points: 72,
    type: 'earn',
    status: 'confirmed',
    description: 'Xac nhan 1.8 kg giay sach',
    createdAt: new Date('2026-08-02T01:21:00.000Z')
  });

  assert.deepEqual(applyRealtimeChange([{ id: 'a', value: 1 }], { eventType: 'INSERT', new: { id: 'b', value: 2 } }), [
    { id: 'b', value: 2 },
    { id: 'a', value: 1 }
  ]);
  assert.deepEqual(applyRealtimeChange([{ id: 'a', value: 1 }], { eventType: 'UPDATE', new: { id: 'a', value: 3 } }), [
    { id: 'a', value: 3 }
  ]);
  assert.deepEqual(applyRealtimeChange([{ id: 'a', value: 1 }], { eventType: 'DELETE', old: { id: 'a' } }), []);
});

test('keeps the actual quantity empty until a volunteer weighs the submission', () => {
  const row = { id: 'sub-2', user_id: 'user-1', bin_id: 'bin-1', waste_type_id: 'paper', quantity: 3, unit: 'kg', status: 'QR_SCANNED' };
  assert.equal(mapSubmissionRow({ ...row, actual_quantity: null }).actualQuantity, undefined);
  assert.equal(mapSubmissionRow({ ...row, actualQuantity: null }).actualQuantity, undefined);
  assert.equal(mapSubmissionRow(row).actualQuantity, undefined);
});

test('maps AI prediction rows from Supabase for mobile and admin review', () => {
  assert.deepEqual(
    mapPredictionRow({
      id: 'ai-1',
      class: 'plastic',
      confidence: '0.88',
      source: 'camera',
      timestamp: '2026-08-02T07:00:00.000Z',
      bin_group: 'Tái chế',
      status: 'pending',
      user_id: 'student-1',
      bin_id: 'bin-1',
      image_name: 'bottle.jpg'
    }),
    {
      id: 'ai-1',
      className: 'plastic',
      confidence: 0.88,
      source: 'camera',
      timestamp: new Date('2026-08-02T07:00:00.000Z'),
      binGroup: 'Tái chế',
      status: 'pending',
      userId: 'student-1',
      binId: 'bin-1',
      imageName: 'bottle.jpg',
      imageUrl: undefined,
      thumbnailUrl: undefined
    }
  );
});

test('maps proof images and attaches them to submissions by submission id', () => {
  const submission = mapSubmissionRow({
    id: 'sub-1',
    user_id: 'student-1',
    bin_id: 'BIN-01',
    waste_type_id: 'paper',
    quantity: 1,
    unit: 'kg',
    qr_token: 'ECO-1',
    status: 'PENDING_REVIEW',
    created_at: '2026-08-02T01:00:00.000Z',
    expired_at: '2026-08-02T01:45:00.000Z'
  });
  const proof = mapProofImageRow({
    id: 'proof-1',
    submission_id: 'sub-1',
    image_url: 'https://cdn.example/proof-1.jpg',
    image_hash: 'hash-1',
    verification_code: 'RVW-1234',
    status: 'pending'
  });

  assert.equal(proof.submissionId, 'sub-1');
  assert.equal(proof.verificationCode, 'RVW-1234');
  assert.equal(attachProofImagesToSubmissions([submission], [proof])[0].proofImage?.imageUrl, 'https://cdn.example/proof-1.jpg');
});

test('maps reward catalog rows from Supabase into mobile rewards', () => {
  assert.deepEqual(
    mapRewardRow({
      id: 'coffee',
      title: 'Ca phe canteen',
      description: 'Giam 50% tai canteen',
      cost_points: '300',
      category_id: 'food',
      category_name: 'Do an',
      status: 'active',
      color: '#F6B83F'
    }),
    {
      id: 'coffee',
      title: 'Ca phe canteen',
      description: 'Giam 50% tai canteen',
      costPoints: 300,
      categoryId: 'food',
      categoryName: 'Do an',
      status: 'active',
      color: '#F6B83F'
    }
  );

  assert.equal(mapRewardRow({ id: 'old', cost_points: 100, status: 'disabled' }).status, 'inactive');
});

test('maps tracked reward stock and leaves unlimited rewards without a stock value', () => {
  assert.equal(mapRewardRow({ id: 'mug', cost_points: 200, stock: 0 }).stock, 0);
  assert.equal(mapRewardRow({ id: 'mug', cost_points: 200, stock: '7' }).stock, 7);
  assert.equal(mapRewardRow({ id: 'mug', cost_points: 200, stock: null }).stock, undefined);
  assert.equal('stock' in mapRewardRow({ id: 'mug', cost_points: 200 }), false);
});
test('maps mission catalog and merges student mission progress', () => {
  const mission = mapMissionRow({
    id: 'submit-3',
    title: 'Gui rac tai che 3 lan',
    description: 'Tao 3 giao dich trong tuan',
    target: '3',
    reward_points: '100',
    action_label: 'Tiep tuc',
    status: 'active'
  });
  const progress = mapUserMissionRow({
    id: 'student-1-submit-3',
    user_id: 'student-1',
    mission_id: 'submit-3',
    current: '2',
    completed: false,
    status: 'active'
  });

  assert.equal(mission.current, 0);
  assert.equal(mission.target, 3);
  assert.equal(progress.userId, 'student-1');
  assert.deepEqual(mergeMissionProgress([mission], [progress], 'student-1'), [
    {
      ...mission,
      current: 2,
      completed: false,
      status: 'active'
    }
  ]);

  const completed = mapUserMissionRow({ id: 'p2', user_id: 'student-1', mission_id: 'submit-3', current: 3, completed: true, status: 'completed' });
  assert.equal(mergeMissionProgress([mission], [completed], 'student-1')[0].actionLabel, 'Xong');
});

test('maps backend mission rows with current progress already merged', () => {
  const mission = mapMissionRow({
    id: 'submit-3',
    title: 'Gui rac tai che 3 lan',
    target: 3,
    rewardPoints: 100,
    actionLabel: 'Tiep tuc',
    current: 2,
    completed: false,
    status: 'active'
  });

  assert.equal(mission.current, 2);
  assert.equal(mission.completed, false);
  assert.equal(mission.actionLabel, 'Tiep tuc');

  const completed = mapMissionRow({
    id: 'submit-3',
    title: 'Gui rac tai che 3 lan',
    target: 3,
    current: 3,
    completed: true,
    status: 'completed',
    actionLabel: 'Xong'
  });
  assert.equal(completed.current, 3);
  assert.equal(completed.completed, true);
  assert.equal(completed.actionLabel, 'Xong');
});
test('maps QR scan logs for volunteer anti-fraud history', () => {
  assert.deepEqual(
    mapQrScanLogRow({
      id: 'scan-1',
      qr_token: 'ECO-1',
      scanned_by: 'vol-1',
      station_id: 'bin-1',
      result: 'WRONG_STATION',
      note: 'Wrong station',
      scanned_at: '2026-08-02T06:00:00.000Z'
    }),
    {
      id: 'scan-1',
      qrToken: 'ECO-1',
      scannedBy: 'vol-1',
      stationId: 'bin-1',
      result: 'WRONG_STATION',
      note: 'Wrong station',
      scannedAt: new Date('2026-08-02T06:00:00.000Z')
    }
  );
});
test('maps avatar keys between Supabase and mobile profile', () => {
  const profile = mapUserRow({ id: 'student-1', name: 'Mai', email: 'mai@school.edu.vn', role: 'student', group: 'CNTT', points: 42, status: 'active', avatar_key: 'sunny' });
  assert.equal(profile.avatarKey, 'sunny');
  assert.equal(toUserRow(profile).avatar_key, 'sunny');
});

test('maps admin-managed avatar presets for mobile selection', () => {
  assert.deepEqual(
    mapAvatarPresetRow({
      key: 'leaf-admin',
      label: 'Lá xanh',
      image_url: 'https://cdn.example/avatar/leaf.png',
      background: '#cbf9e4',
      tile: '#a8f2ab',
      accent: '#8bc34a',
      face: '#2c6e6e',
      status: 'active',
      sort_order: '4'
    }),
    {
      key: 'leaf-admin',
      label: 'Lá xanh',
      imageUrl: 'https://cdn.example/avatar/leaf.png',
      background: '#cbf9e4',
      tile: '#a8f2ab',
      accent: '#8bc34a',
      face: '#2c6e6e',
      status: 'active',
      sortOrder: 4
    }
  );
  assert.equal(mapAvatarPresetRow({ key: 'hidden', label: 'Ẩn', status: 'disabled' }).status, 'inactive');
});

test('mission rows say whether they count submissions, days or an amount', () => {
  const unitOf = (progressBy: unknown) => mapMissionRow({ id: 'm', target: 3, progressBy }).progressUnit;
  assert.equal(unitOf('days'), 'ngày');
  assert.equal(unitOf('times'), 'lượt');
  assert.equal(unitOf('quantity'), undefined);
  assert.equal(unitOf(undefined), undefined);
});
