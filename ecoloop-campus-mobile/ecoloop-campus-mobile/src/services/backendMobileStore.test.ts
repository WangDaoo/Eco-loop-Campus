import assert from 'node:assert/strict';
import test from 'node:test';
import { createBackendMobileStore } from './backendMobileStore';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: async (key: string) => values.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: async (key: string) => {
      values.delete(key);
    },
  };
}

function response(payload: unknown, ok = true, status = ok ? 200 : 400) {
  return {
    ok,
    status,
    json: async () => payload,
  };
}

test('inventory receipts and work claims preserve server scope, token, idempotency and version', async () => {
  const calls: Array<{url:string;init:any}> = [];
  const store = createBackendMobileStore({storage:memoryStorage(),initialToken:'operator-session',fetcher:async (url,init)=>{calls.push({url,init});return response({data:{id:'result'}});}});
  await store.operationsRequest('inventory','/receipts',{locationId:'pickup-a',rewardId:'bottle',quantity:1,reason:'Biên bản nhận',clientRequestId:'persistent-receipt-key-001'});
  await store.operationsRequest('work','/work-a/claim',{version:7,reason:'Nhận việc'});
  assert.ok(calls[0].url.endsWith('/api/mobile/inventory/receipts'));
  assert.equal(calls[0].init.headers.Authorization,'Bearer operator-session');
  assert.equal(JSON.parse(calls[0].init.body).clientRequestId,'persistent-receipt-key-001');
  assert.equal(JSON.parse(calls[0].init.body).locationId,'pickup-a');
  assert.ok(calls[1].url.endsWith('/api/mobile/work/work-a/claim'));
  assert.equal(JSON.parse(calls[1].init.body).version,7);
  const offline = createBackendMobileStore({storage:memoryStorage(),initialToken:'operator-session',fetcher:async ()=>{throw new Error('Network request failed');}});
  await assert.rejects(()=>offline.operationsRequest('inventory','/receipts',{clientRequestId:'same-request-on-retry'}));
});

test('student operators keep their own identity and receive assigned workload', async () => {
  const profile={id:'student',name:'Student',email:'s@hyute.edu.vn',role:'student' as const,group:'CNTT',status:'active' as const,points:1000};
  const store=createBackendMobileStore({storage:memoryStorage(),initialToken:'session',fetcher:async()=>response({currentUser:{...profile,capabilities:['contribution.verify'],availablePoints:800,heldPoints:200,achievementPoints:500},submissions:[{id:'own',userId:'student'},{id:'assigned',userId:'other'}]})});
  const data=await store.loadInitialData(profile);
  assert.equal(data.currentUser?.role,'student');
  assert.equal(data.currentUser?.availablePoints,800);
  assert.equal(data.currentUser?.achievementPoints,500);
  assert.deepEqual(data.submissions.map(s=>s.id),['own','assigned']);
});

test('cached account data is available on a network failure but never after session revocation',async()=>{
  const storage=memoryStorage();let offline=false,revoked=false;
  const store=createBackendMobileStore({storage,initialToken:'session',fetcher:async url=>{
    if(revoked)return response({detail:'SESSION_EXPIRED'},false,401);
    if(offline)throw new Error('Network request failed');
    return url.endsWith('/api/auth/me') ? response({user:{id:'a',role:'student',status:'active'}}) : response({currentUser:{id:'a',role:'student',status:'active'},stations:[{id:'bin'}],wasteTypes:[{id:'paper'}]});
  }});
  const profile=(await store.loadSessionProfile())!;await store.loadInitialData(profile);
  offline=true;assert.equal((await store.loadSessionProfile())?.id,'a');assert.equal((await store.loadInitialData(profile)).offlineCached,true);
  await assert.rejects(()=>store.loadInitialData({...profile,id:'b'}));
  revoked=true;await assert.rejects(()=>store.loadSessionProfile());assert.equal(await storage.getItem('ecoloop_last_verified_user'),null);
});

test('volunteer operations use assigned shift and task transition endpoints', async () => {
  const calls: Array<{ url: string; init: any }> = [];
  const store = createBackendMobileStore({
    storage: memoryStorage(), initialToken: 'volunteer-session',
    fetcher: async (url, init) => { calls.push({ url, init }); return response({ data: {} }); },
  });
  await store.transitionDutyShift('shift-1', 'check-in');
  await store.transitionDutyShift('shift-1', 'check-out', 'Đã bàn giao');
  await store.transitionCollectionTask('task-1', 'start');
  await store.transitionCollectionTask('task-1', 'complete', 'Đã gom giấy');
  assert.ok(calls[0].url.endsWith('/api/mobile/operations/shifts/shift-1/check-in'));
  assert.equal(JSON.parse(calls[1].init.body).note, 'Đã bàn giao');
  assert.ok(calls[3].url.endsWith('/api/mobile/operations/tasks/task-1/complete'));
  assert.equal(calls[3].init.headers.Authorization, 'Bearer volunteer-session');
});

test('password recovery sends email and one-use code to public backend endpoints', async () => {
  const calls: Array<{ url: string; body: any }> = [];
  const store = createBackendMobileStore({
    storage: memoryStorage(),
    fetcher: async (url, init) => {
      calls.push({ url, body: JSON.parse(init.body) });
      return response({ message: 'Mã đã gửi', ok: true });
    },
  });
  assert.equal(await store.requestPasswordRecovery(' student@hyute.edu.vn '), 'Mã đã gửi');
  await store.resetPassword('student@hyute.edu.vn', ' 12345678 ', 'NewPassword');
  assert.ok(calls[0].url.endsWith('/api/auth/forgot-password'));
  assert.equal(calls[0].body.email, 'student@hyute.edu.vn');
  assert.deepEqual(calls[1].body, { email: 'student@hyute.edu.vn', code: '12345678', newPassword: 'NewPassword' });
});

test('expired backend session clears storage and notifies the app', async () => {
  let expired = 0;
  const storage = memoryStorage();
  await storage.setItem('ecoloop_backend_token', 'old-session');
  const store = createBackendMobileStore({
    storage,
    onSessionExpired: () => { expired += 1; },
    fetcher: async () => response({ detail: 'SESSION_EXPIRED' }, false, 401),
  });
  await assert.rejects(() => store.loadSessionProfile(), /đăng nhập lại/);
  assert.equal(expired, 1);
  assert.equal(await storage.getItem('ecoloop_backend_token'), null);
});

test('changing password clears the current session after server revocation', async () => {
  let expired = false;
  const store = createBackendMobileStore({
    initialToken: 'active-session', storage: memoryStorage(),
    onSessionExpired: () => { expired = true; },
    fetcher: async () => response({ ok: true }),
  });
  await store.updatePassword('student@hyute.edu.vn', 'OldPassword', 'NewPassword');
  assert.equal(expired, true);
  assert.equal(await store.loadSessionProfile(), undefined);
});

test('risk review from confirmation cannot become a local point award', async () => {
  const store = createBackendMobileStore({
    storage: memoryStorage(),
    fetcher: async () => response({ data: { status: 'PENDING_REVIEW', points: 0 } }),
  });
  await assert.rejects(() => store.confirmSubmission('submission-1', 50, 'volunteer-1', '', []), /chuyển đến quản trị viên/);
});

test('backend mobile store signs in through FastAPI auth and stores bearer token', async () => {
  const calls: Array<{ url: string; init?: any }> = [];
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async (url, init) => {
      calls.push({ url, init });
      return response({
        token: 'token-1',
        tokenType: 'Bearer',
        user: { id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 0 },
      });
    },
  });

  const user = await store.signIn('student', 'student@school.edu.vn', '123456');

  assert.equal(user.id, 'student-1');
  assert.equal(calls[0].url, 'https://api.example.test/api/auth/login');
  assert.equal(JSON.parse(calls[0].init.body).password, '123456');
});

test('backend mobile store keeps pending volunteer registrations outside app shell', async () => {
  const calls: Array<{ url: string; init?: any }> = [];
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async (url, init) => {
      calls.push({ url, init });
      return response({
        user: { id: 'volunteer-1', name: 'TN V', email: 'volunteer@school.edu.vn', role: 'volunteer', status: 'pending', points: 0 },
      }, true, 201);
    },
  });

  const user = await store.signUp('TN V', 'volunteer@school.edu.vn', '123456', 'volunteer', {
    studentCode: 'HYUTEVOL2026',
    facultyCode: 'information-technology',
    phoneNumber: '0912345678',
  });

  assert.equal(user.status, 'pending');
  assert.deepEqual(JSON.parse(calls[0].init.body), {
    name: 'TN V',
    email: 'volunteer@school.edu.vn',
    password: '123456',
    role: 'volunteer',
    studentCode: 'HYUTEVOL2026',
    facultyCode: 'information-technology',
    phoneNumber: '0912345678',
  });
});

test('backend mobile store loads faculty catalog and completes a legacy profile', async () => {
  const calls: Array<{ url: string; init?: any }> = [];
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    initialToken: 'token-1',
    storage: memoryStorage(),
    fetcher: async (url, init) => {
      calls.push({ url, init });
      if (url.endsWith('/api/catalog/faculties')) {
        return response({ data: [{ code: 'information-technology', name: 'Khoa Công nghệ thông tin', status: 'active', sortOrder: 4 }] });
      }
      return response({ user: {
        id: 'student-1', name: 'Sinh viên', email: 'student@hyute.edu.vn', role: 'student', status: 'active', points: 0,
        studentCode: 'SV20260001', facultyCode: 'information-technology', facultyName: 'Khoa Công nghệ thông tin',
        phoneNumber: '0912345678', profileCompleted: true, requiresProfileCompletion: false,
      } });
    },
  });

  const faculties = await store.loadFaculties();
  const user = await store.updateProfile({
    studentCode: 'SV20260001',
    facultyCode: 'information-technology',
    phoneNumber: '0912345678',
  });

  assert.equal(faculties[0].name, 'Khoa Công nghệ thông tin');
  assert.equal(user.requiresProfileCompletion, false);
  assert.equal(calls[1].url, 'https://api.example.test/api/users/me/profile');
  assert.equal(calls[1].init.method, 'PATCH');
});

test('backend mobile store loads initial data from PostgreSQL backend payload', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async () => response({
      users: [{ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 5 }],
      stations: [{ id: 'bin-e1', name: 'Trạm E1', binGroup: 'recycle', location: 'Sảnh E1', status: 'active', capacity: 30, qrCode: 'ECL-ST-E1', mapX: 50, mapY: 40 }],
      wasteTypes: [{ id: 'paper', name: 'Giấy', unit: 'kg', pointPerUnit: 5, recycleMethod: 'Tái chế', status: 'active' }],
      predictions: [],
      submissions: [],
      pointTransactions: [],
      feedbacks: [],
      missions: [],
      rewards: [],
      rewardRedemptions: [],
      proofImages: [],
      qrScanLogs: [],
      avatarOptions: [{ key: 'leaf', label: 'Lá xanh', imageUrl: '/uploads/avatars/leaf.png' }],
    }),
  });

  const data = await store.loadInitialData({ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', group: '', points: 0, status: 'active' });

  assert.equal(data.stations[0].id, 'bin-e1');
  assert.equal(data.stations[0].mapX, 50);
  assert.equal(data.avatarOptions[0].imageUrl, 'https://api.example.test/uploads/avatars/leaf.png');
});

test('backend mobile store prefers currentUser from polling data for live point refresh', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async () => response({
      currentUser: { id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 25 },
      users: [{ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 5 }],
      stations: [],
      wasteTypes: [],
      predictions: [],
      submissions: [{
        id: 'sub-1',
        userId: 'student-1',
        binId: 'bin-e1',
        wasteTypeId: 'paper',
        quantity: 1,
        unit: 'kg',
        qrToken: 'ECL-SUB-1',
        status: 'POINT_CONFIRMED',
        createdAt: '2026-09-13T10:00:00.000Z',
        expiredAt: '2026-09-13T10:45:00.000Z',
        actualQuantity: 1,
      }],
      pointTransactions: [{ id: 'point-1', userId: 'student-1', submissionId: 'sub-1', points: 20, source: 'qr_submission', status: 'confirmed' }],
      feedbacks: [],
      missions: [],
      rewards: [],
      rewardRedemptions: [],
      proofImages: [],
      qrScanLogs: [],
      avatarOptions: [],
    }),
  });

  const data = await store.loadInitialData({ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', group: '', points: 5, status: 'active' });

  assert.equal(data.users[0].id, 'student-1');
  assert.equal(data.users[0].points, 25);
  assert.equal(data.submissions[0].status, 'POINT_CONFIRMED');
  assert.equal(data.pointTransactions[0].submissionId, 'sub-1');
});

test('backend mobile store normalizes relative user avatar URLs from PostgreSQL backend', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async () => response({
      users: [{ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 5, avatarKey: 'leaf', avatarUrl: '/uploads/avatars/leaf.png' }],
      stations: [],
      wasteTypes: [],
      predictions: [],
      submissions: [],
      pointTransactions: [],
      feedbacks: [],
      missions: [],
      rewards: [],
      rewardRedemptions: [],
      proofImages: [],
      qrScanLogs: [],
      avatarOptions: [{ key: 'leaf', label: 'Lá xanh', imageUrl: '/uploads/avatars/leaf.png' }],
    }),
  });

  const data = await store.loadInitialData({ id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', group: '', points: 0, status: 'active' });

  assert.equal(data.users[0].avatarUrl, 'https://api.example.test/uploads/avatars/leaf.png');
});

test('backend mobile store normalizes selected avatar URL after profile update', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async () => response({
      user: { id: 'student-1', name: 'Sinh viên', email: 'student@school.edu.vn', role: 'student', status: 'active', points: 5, avatarKey: 'leaf', avatarUrl: '/uploads/avatars/leaf.png' },
    }),
  });

  const user = await store.updateAvatar('student-1', 'leaf');

  assert.equal(user.avatarUrl, 'https://api.example.test/uploads/avatars/leaf.png');
});

test('backend mobile store creates scans and confirms QR submissions via backend transaction API', async () => {
  const calls: string[] = [];
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    initialToken: 'token-1',
    fetcher: async (url, init) => {
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (String(url).endsWith('/api/mobile/recycling-submissions')) {
        return response({ data: { id: 'sub-1', userId: 'student-1', binId: 'bin-e1', wasteTypeId: 'paper', quantity: 1, unit: 'kg', qrToken: 'ECL-SUB-1', status: 'CREATED', createdAt: new Date().toISOString(), expiredAt: new Date(Date.now() + 100000).toISOString() } }, true, 201);
      }
      if (String(url).endsWith('/api/mobile/recycling-submissions/scan')) {
        return response({ data: { result: 'SUCCESS', submissionId: 'sub-1' } });
      }
      return response({ data: { status: 'POINT_CONFIRMED', points: 5, submissionId: 'sub-1' } });
    },
  });

  const submission = await store.createSubmission('student-1', { binId: 'bin-e1', wasteTypeId: 'paper', quantity: 1 }, []);
  const scan = await store.markSubmissionScanned('ECL-SUB-1', 'volunteer-1', 'bin-e1');
  const confirmation = await store.confirmSubmission('sub-1', 1, 'volunteer-1', 'OK', []);

  assert.equal(submission.qrToken, 'ECL-SUB-1');
  assert.equal(scan.result, 'SUCCESS');
  assert.equal(confirmation.submission.status, 'POINT_CONFIRMED');
  assert.equal(confirmation.point.points, 5);
  assert.match(calls.join('\n'), /POST https:\/\/api\.example\.test\/api\/mobile\/recycling-submissions\/sub-1\/confirm/);
});

test('backend mobile store normalizes saved prediction image URLs for native image preview', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    initialToken: 'token-1',
    fetcher: async (url) => {
      if (String(url).endsWith('/api/uploads/predictions')) {
        return response({ data: { imageUrl: '/uploads/predictions/2026-09-13/bottle.jpg', imageName: 'bottle.jpg' } }, true, 201);
      }
      return response({
        data: {
          id: 'prediction-1',
          class: 'plastic',
          confidence: 0.92,
          source: 'upload',
          imageUrl: '/uploads/predictions/2026-09-13/bottle.jpg',
          imageName: 'bottle.jpg',
        },
      }, true, 201);
    },
  });

  const prediction = await store.saveAiPrediction('student-1', {
    className: 'plastic',
    confidence: 0.92,
    source: 'upload',
    imageUri: 'file:///tmp/bottle.jpg',
    imageName: 'bottle.jpg',
    mimeType: 'image/jpeg',
  });

  assert.equal(prediction.imageUrl, 'https://api.example.test/uploads/predictions/2026-09-13/bottle.jpg');
});

test('backend mobile store surfaces backend errors without Supabase fallback wording', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    fetcher: async () => response({ detail: 'PostgreSQL chưa sẵn sàng' }, false, 503),
  });

  await assert.rejects(
    () => store.signIn('student', 'student@school.edu.vn', '123456'),
    /PostgreSQL chưa sẵn sàng/
  );
});

test('backend mobile store maps proof image backend error to a helpful QR message', async () => {
  const store = createBackendMobileStore({
    baseUrl: 'https://api.example.test',
    storage: memoryStorage(),
    initialToken: 'token-1',
    fetcher: async () => response({ detail: 'PROOF_IMAGE_REQUIRED', code: 'PROOF_IMAGE_REQUIRED' }, false, 400),
  });

  await assert.rejects(
    () => store.createSubmission('student-1', { binId: 'bin-1', wasteTypeId: 'paper', quantity: 1 }, []),
    /Hãy chụp ảnh hoặc tải ảnh rác lên trước khi tạo mã QR/
  );
});
