import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOKEN_KEY } from './sessionToken';
import {
  AvatarPreset,
  DutyShift,
  CollectionTask,
  BinStation,
  CreateFeedbackInput,
  CreateProofImageInput,
  CreateSubmissionInput,
  EcoPointTransaction,
  Faculty,
  Feedback,
  Mission,
  PredictionRecord,
  ProofImage,
  QRScanLog,
  QRScanOutcome,
  RecyclingSubmission,
  Reward,
  RewardRedemption,
  RewardScanResult,
  SavePredictionInput,
  StudentProfileInput,
  UserProfile,
  UserRole,
  WasteType,
} from '../types';
import {
  attachProofImagesToSubmissions,
  mapAvatarPresetRow,
  mapBinRow,
  mapFeedbackRow,
  mapMissionRow,
  mapPointHistoryRow,
  mapPredictionRow,
  mapProofImageRow,
  mapQrScanLogRow,
  mapRewardRedemptionRow,
  mapRewardRow,
  mapSubmissionRow,
  mapUserRow,
  mapWasteTypeRow,
} from './supabaseAdapters';
import { buildBackendAssetUrl } from './backendAvatarService';
import { createMomentsApi, MOMENT_ERROR_MESSAGES, MomentsApi } from './momentsApi';

type Row = Record<string, any>;
type FetchLike = (url: string, init?: any) => Promise<{ ok?: boolean; status?: number; json(): Promise<unknown> }>;
type StorageLike = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

export type MobileInitialData = {
  offlineCached?: boolean;
  dutyShifts?: DutyShift[];
  collectionTasks?: CollectionTask[];
  currentUser?: UserProfile;
  users: UserProfile[];
  stations: BinStation[];
  wasteTypes: WasteType[];
  predictions: PredictionRecord[];
  submissions: RecyclingSubmission[];
  pointTransactions: EcoPointTransaction[];
  feedbacks: Feedback[];
  missions: Mission[];
  rewards: Reward[];
  rewardRedemptions: RewardRedemption[];
  proofImages: ProofImage[];
  qrScanLogs: QRScanLog[];
  avatarOptions: AvatarPreset[];
};

export type SchemaHealth = {
  ok: boolean;
  missingTables: string[];
  message: string;
};

export type OperatingReadiness = {
  ok: boolean;
  missing: string[];
};

export type BackendMobileStore = {
  moments: MomentsApi;
  engagementRequest(path?: string, body?: Record<string, unknown>): Promise<Record<string, any>>;
  dailyRequest(path?: string, body?: Record<string, unknown>): Promise<Record<string, any>>;
  uploadSubmissionImage(uri: string, owner: string): Promise<string>;
  transitionDutyShift(id: string, action: 'check-in' | 'check-out', note?: string): Promise<void>;
  transitionCollectionTask(id: string, action: 'start' | 'complete', note?: string): Promise<void>;
  checkSchema(): Promise<SchemaHealth>;
  getOperatingReadiness(data: Pick<MobileInitialData, 'stations' | 'wasteTypes'>): OperatingReadiness;
  signIn(role: UserRole, email: string, password: string): Promise<UserProfile>;
  signUp(name: string, email: string, password: string, role: UserRole, profile: StudentProfileInput): Promise<UserProfile>;
  loadFaculties(): Promise<Faculty[]>;
  updateProfile(profile: StudentProfileInput): Promise<UserProfile>;
  updatePassword(email: string, currentPassword: string, newPassword: string): Promise<void>;
  signOut(): Promise<void>;
  requestPasswordRecovery(email: string): Promise<string>;
  resetPassword(email: string, code: string, newPassword: string): Promise<void>;
  loadSessionProfile(): Promise<UserProfile | undefined>;
  loadInitialData(profile: UserProfile): Promise<MobileInitialData>;
  updateAvatar(userId: string, avatarKey: string): Promise<UserProfile>;
  uploadAvatarPhoto(imageUri: string): Promise<UserProfile>;
  deleteAvatarPhoto(): Promise<UserProfile>;
  createSubmission(userId: string, input: CreateSubmissionInput, wasteTypes: WasteType[]): Promise<RecyclingSubmission>;
  saveAiPrediction(userId: string, input: SavePredictionInput): Promise<PredictionRecord>;
  uploadSubmissionPhoto(input: { imageUri: string; imageName?: string; mimeType?: string }): Promise<string>;
  markSubmissionScanned(qrToken: string, volunteerId: string, stationId?: string): Promise<QRScanOutcome>;
  confirmSubmission(
    submissionId: string,
    actualQuantity: number,
    volunteerId: string,
    volunteerNote: string | undefined,
    wasteTypes: WasteType[]
  ): Promise<{ submission: RecyclingSubmission; point: EcoPointTransaction }>;
  rejectSubmission(submissionId: string, volunteerId: string, volunteerNote?: string): Promise<RecyclingSubmission>;
  requestReview(submissionId: string, volunteerId: string, volunteerNote?: string): Promise<RecyclingSubmission>;
  attachProofImage(submissionId: string, input: CreateProofImageInput): Promise<ProofImage>;
  submitFeedback(user: UserProfile, input: CreateFeedbackInput): Promise<Feedback>;
  requestReward(userId: string, reward: Reward): Promise<RewardRedemption>;
  requestRewardBatch(userId: string, items: Array<{ rewardId: string; quantity: number }>, rewards: Reward[]): Promise<RewardRedemption>;
  scanRewardRedemption(qrToken: string): Promise<RewardScanResult>;
  cancelRewardRedemption(batchId: string): Promise<RewardRedemption>;
};

const DEFAULT_API_URL = 'http://10.0.2.2:8000';
const LOGIN_FAILURE_MESSAGE = 'Sai tài khoản, mật khẩu hoặc vai trò';
const LAST_USER_KEY = 'ecoloop_last_verified_user';
export function isTemporaryFailure(error: unknown) {
  const status = Number((error as { status?: number })?.status || 0);
  return status === 0 || status >= 500 || status === 408 || status === 429;
}

function normalizedBaseUrl(baseUrl: string) {
  return baseUrl.replace(/\/+$/, '');
}

function normalizeAvatar(row: Row, baseUrl: string) {
  const mapped = mapAvatarPresetRow(row);
  return { ...mapped, imageUrl: buildBackendAssetUrl(mapped.imageUrl, baseUrl) };
}

function normalizeUser(row: Row, baseUrl: string) {
  const mapped = mapUserRow(row);
  return { ...mapped, avatarUrl: buildBackendAssetUrl(mapped.avatarUrl, baseUrl) };
}

function normalizePrediction(row: Row, baseUrl: string) {
  const mapped = mapPredictionRow(row);
  return {
    ...mapped,
    imageUrl: buildBackendAssetUrl(mapped.imageUrl, baseUrl),
    thumbnailUrl: buildBackendAssetUrl(mapped.thumbnailUrl, baseUrl),
  };
}

function normalizeProofImage(row: Row, baseUrl: string) {
  const mapped = mapProofImageRow(row);
  return { ...mapped, imageUrl: buildBackendAssetUrl(mapped.imageUrl, baseUrl) ?? mapped.imageUrl };
}

function readiness(data: Pick<MobileInitialData, 'stations' | 'wasteTypes'>): OperatingReadiness {
  const missing: string[] = [];
  if (data.stations.length === 0) missing.push('bins');
  if (data.wasteTypes.length === 0) missing.push('waste_types');
  return { ok: missing.length === 0, missing };
}

const BACKEND_ERROR_MESSAGES: Record<string, string> = {
  PROOF_IMAGE_REQUIRED: 'Hãy chụp ảnh hoặc tải ảnh rác lên trước khi tạo mã QR.',
  INVALID_STATION: 'Trạm không hợp lệ hoặc đang tạm dừng.',
  INVALID_WASTE_TYPE: 'Loại rác không hợp lệ hoặc chưa được bật.',
  INVALID_QUANTITY: 'Số lượng chưa đúng.',
  VOLUNTEER_DUTY_REQUIRED: 'Bạn cần check-in ca được phân công tại đúng trạm trước khi xác nhận.',
  SHIFT_OUTSIDE_WINDOW: 'Chưa đến giờ trực hoặc ca đã kết thúc.',
  SHIFT_PENDING_SUBMISSIONS: 'Hãy xử lý các QR đã nhận trước khi kết thúc ca.',
  SHIFT_ALREADY_CHECKED_IN: 'Bạn đang check-in một ca khác.',
  OPERATION_FORBIDDEN: 'Công việc này được phân công cho người khác.',
  INVALID_OPERATION_INPUT: 'Hãy điền đầy đủ thông tin và kết quả xử lý.',
  INVALID_OPERATION_STATUS: 'Trạng thái đã thay đổi. Hãy tải lại dữ liệu.',
  SESSION_EXPIRED: 'Phiên đăng nhập đã hết hiệu lực. Hãy đăng nhập lại.',
  INVALID_RESET_CODE: 'Mã khôi phục không hợp lệ, đã hết hạn hoặc vượt số lần thử.',
  EMAIL_SERVICE_UNAVAILABLE: 'Dịch vụ email chưa sẵn sàng. Hãy liên hệ quản trị viên.',
  RISK_REVIEW_REQUIRED: 'Giao dịch cần quản trị viên kiểm tra trước khi cộng điểm.',
  INVALID_STUDENT: 'Tài khoản sinh viên chưa được kích hoạt.',
  INVALID_VOLUNTEER: 'Tài khoản tình nguyện viên chưa được kích hoạt.',
  BIN_NOT_FOUND: 'Không tìm thấy trạm thu gom.',
  WASTE_TYPE_NOT_FOUND: 'Không tìm thấy loại rác.',
  SUBMISSION_NOT_FOUND: 'Không tìm thấy giao dịch này. Hãy quét lại mã QR.',
  INVALID_SUBMISSION_STATUS: 'Giao dịch không còn ở trạng thái chờ xác nhận. Hãy tải lại danh sách.',
  SUBMISSION_ACTOR_MISMATCH: 'Giao dịch này đang được một tình nguyện viên khác xử lý.',
  REWARD_ITEMS_REQUIRED: 'Hãy chọn phần thưởng muốn đổi.',
  ACTIVE_REWARD_BATCH_EXISTS: 'Bạn đang có một mã đổi thưởng chưa dùng. Hãy dùng hoặc hủy mã đó trước.',
  REWARD_NOT_FOUND: 'Phần thưởng không còn mở để đổi.',
  REWARD_OUT_OF_STOCK: 'Phần thưởng đã hết hàng.',
  DUPLICATE_REWARD_ITEM: 'Phần thưởng bị chọn trùng.',
  REWARD_TOTAL_INVALID: 'Tổng điểm đổi thưởng không hợp lệ.',
  INVALID_REWARD_QUANTITY: 'Số lượng phần thưởng chưa đúng.',
  INVALID_REDEMPTION_ACTOR: 'Chỉ tình nguyện viên hoặc admin mới được xác nhận đổi thưởng.',
  REWARD_BATCH_NOT_FOUND: 'Không tìm thấy mã đổi thưởng.',
  REWARD_BATCH_ALREADY_PROCESSED: 'Mã đổi thưởng đã được xử lý trước đó.',
  REWARD_BATCH_EXPIRED: 'Mã đổi thưởng đã hết hạn. Sinh viên cần tạo mã mới.',
  INSUFFICIENT_POINTS: 'Sinh viên không đủ Ecopoint để đổi phần thưởng này.',
  INVALID_REDEMPTION_STATUS: 'Mã đổi thưởng không còn ở trạng thái chờ.',
  USER_NOT_FOUND: 'Không tìm thấy tài khoản.',
  POINT_BALANCE_WOULD_BE_NEGATIVE: 'Số dư Ecopoint không đủ.',
  INVALID_AVATAR_IMAGE: 'Ảnh không hợp lệ. Hãy chọn ảnh JPEG, PNG hoặc WEBP.',
  AVATAR_IMAGE_TOO_LARGE: 'Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn.',
  ...MOMENT_ERROR_MESSAGES,
};

const DEFAULT_REQUEST_TIMEOUT_MS = 20000;
const UPLOAD_REQUEST_TIMEOUT_MS = 60000;
const NETWORK_MESSAGE = 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.';
const TIMEOUT_MESSAGE = 'Máy chủ phản hồi quá lâu. Kiểm tra kết nối mạng rồi thử lại.';
const SESSION_EXPIRED_MESSAGE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
const AUTH_ENTRY_PATHS = ['/api/auth/login', '/api/auth/register', '/api/auth/change-password'];

export class SessionExpiredError extends Error {
  readonly code = 'SESSION_EXPIRED';
  readonly status = 401;

  constructor(message = SESSION_EXPIRED_MESSAGE) {
    super(message);
    this.name = 'SessionExpiredError';
  }
}

/**
 * Error raised for a non-2xx backend response. The message is the Vietnamese text shown to users,
 * while the raw backend code stays on `code` (and in the string form) for logs and contract checks.
 */
export class BackendRequestError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(message: string, code: string, status: number) {
    super(message);
    this.name = 'BackendRequestError';
    this.code = code;
    this.status = status;
  }

  toString() {
    return this.code && this.code !== this.message ? `${this.name} [${this.code}]: ${this.message}` : `${this.name}: ${this.message}`;
  }
}

export function isSessionExpiredError(error: unknown) {
  return error instanceof SessionExpiredError || (error as { code?: string } | null)?.code === 'SESSION_EXPIRED';
}

/**
 * Trả về true nếu lỗi là do kết nối mạng, timeout hoặc lỗi phía máy chủ (5xx/408/429) —
 * những lỗi này cần hiển thị trong thanh trạng thái đồng bộ. Lỗi nghiệp vụ (4xx) không
 * được đặt vào thanh trạng thái mà phải ném thẳng để màn hình hiện thông báo tại chỗ.
 */
export function isConnectionError(error: unknown): boolean {
  if (isSessionExpiredError(error)) return false;
  if (error instanceof BackendRequestError) return isTemporaryFailure(error);
  if (error instanceof Error) {
    // Lỗi mạng được tạo bằng Object.assign(new Error(NETWORK_MESSAGE), { cause }) nên có thuộc tính cause.
    if (Object.prototype.hasOwnProperty.call(error, 'cause')) return true;
    // Lỗi timeout: Error đơn giản với TIMEOUT_MESSAGE.
    return error.message === TIMEOUT_MESSAGE;
  }
  return false;
}

export function toBackendRelativeAssetPath(url: string | undefined, baseUrl: string) {
  const value = String(url ?? '').trim();
  const base = normalizedBaseUrl(baseUrl);
  if (base && value.startsWith(`${base}/uploads/`)) return value.slice(base.length);
  return value;
}

function friendlyBackendErrorMessage(value: unknown) {
  const code = String(value ?? '').trim();
  return BACKEND_ERROR_MESSAGES[code] ?? code;
}

async function readError(response: { status?: number; json(): Promise<unknown> }) {
  const status = response.status ?? 0;
  const unavailable = `Backend chưa sẵn sàng (${status})`;
  try {
    const payload = (await response.json()) as Row;
    const raw = payload.detail ?? payload.error ?? payload.message ?? payload.code;
    const code = typeof raw === 'string' ? raw.trim() : '';
    return new BackendRequestError(friendlyBackendErrorMessage(raw ?? unavailable), code, status);
  } catch {
    return new BackendRequestError(unavailable, '', status);
  }
}

function fallbackSubmission(id: string, status: RecyclingSubmission['status']): RecyclingSubmission {
  const now = new Date();
  return {
    id,
    userId: '',
    binId: '',
    wasteTypeId: '',
    quantity: 0,
    unit: 'item',
    qrToken: '',
    status,
    createdAt: now,
    expiredAt: now,
  };
}

function fallbackPoint(submissionId: string, points: number): EcoPointTransaction {
  return {
    id: `point-${submissionId}-${Date.now()}`,
    userId: '',
    submissionId,
    points: Math.abs(points),
    type: points < 0 ? 'spend' : 'earn',
    status: 'confirmed',
    description: 'Cập nhật Ecopoint',
    source: 'qr_submission',
    createdAt: new Date(),
  };
}

export function createBackendMobileStore({
  baseUrl = process.env.EXPO_PUBLIC_API_URL ?? DEFAULT_API_URL,
  fetcher = fetch as FetchLike,
  storage = AsyncStorage as StorageLike,
  initialToken = '',
  onSessionExpired,
  requestTimeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
}: {
  baseUrl?: string;
  fetcher?: FetchLike;
  storage?: StorageLike;
  initialToken?: string;
  onSessionExpired?: () => void;
  requestTimeoutMs?: number;
} = {}): BackendMobileStore {
  const endpointBaseUrl = normalizedBaseUrl(baseUrl);
  let token = initialToken;
  // Storage is read once: while a sign-out is still being written, it would hand back the old session.
  let tokenLoaded = Boolean(initialToken);

  async function getToken() {
    if (tokenLoaded) return token;
    const stored = (await storage.getItem(TOKEN_KEY)) ?? '';
    if (!tokenLoaded) {
      token = stored;
      tokenLoaded = true;
    }
    return token;
  }

  async function setToken(nextToken: string) {
    token = nextToken;
    tokenLoaded = true;
    if (nextToken) await storage.setItem(TOKEN_KEY, nextToken);
    else { await storage.removeItem(TOKEN_KEY); await storage.removeItem(LAST_USER_KEY); }
  }

  async function request(path: string, init: any = {}) {
    const { timeoutMs, ...fetchInit } = init;
    const headers: Record<string, string> = { ...(fetchInit.headers ?? {}) };
    const isFormData = typeof FormData !== 'undefined' && fetchInit.body instanceof FormData;
    if (fetchInit.body !== undefined && !isFormData) {
      headers['Content-Type'] = 'application/json';
      fetchInit.body = JSON.stringify(fetchInit.body);
    }
    const currentToken = await getToken();
    if (currentToken) headers.Authorization = `Bearer ${currentToken}`;

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : undefined;
    const limitMs = Number(timeoutMs ?? (isFormData ? Math.max(requestTimeoutMs, UPLOAD_REQUEST_TIMEOUT_MS) : requestTimeoutMs));
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        controller?.abort();
        reject(new Error(TIMEOUT_MESSAGE));
      }, limitMs);
    });

    let response: Awaited<ReturnType<FetchLike>>;
    try {
      response = await Promise.race([
        fetcher(`${endpointBaseUrl}${path}`, { ...fetchInit, headers, signal: controller?.signal }),
        timeout,
      ]);
    } catch (error) {
      if (timedOut) throw new Error(TIMEOUT_MESSAGE);
      // fetch chỉ ném lỗi khi không tới được máy chủ; câu gốc của React Native là tiếng Anh.
      throw Object.assign(new Error(NETWORK_MESSAGE), { cause: error });
    } finally {
      if (timer) clearTimeout(timer);
    }

    if (!response.ok) {
      if (response.status === 401 && currentToken && !AUTH_ENTRY_PATHS.includes(path)) {
        // A late answer for a session that has already been replaced must not end the new one.
        if (currentToken === token) {
          await setToken('');
          onSessionExpired?.();
        }
        throw new SessionExpiredError();
      }
      throw await readError(response);
    }
    return response.json() as Promise<Row>;
  }

  function isLocalImageUri(uri?: string) {
    const value = String(uri ?? '').trim();
    return Boolean(value) && !/^https?:\/\//i.test(value) && !value.startsWith('/uploads/');
  }

  async function uploadPredictionImage(input: SavePredictionInput) {
    const formData = new FormData();
    formData.append('file', {
      uri: input.imageUri,
      name: input.imageName ?? 'waste-capture.jpg',
      type: input.mimeType ?? 'image/jpeg',
    } as any);
    const payload = await request('/api/uploads/predictions', { method: 'POST', body: formData });
    return payload.data as Row;
  }

  /** Bản nháp có thể được gửi sau khi đổi tài khoản, nên máy chủ kiểm tra ảnh có đúng chủ sở hữu hay không. */
  async function uploadOwnedPhoto(uri: string, owner: string) {
    const formData = new FormData();
    formData.append('file', { uri, name: 'waste-capture.jpg', type: 'image/jpeg' } as any);
    const payload = await request('/api/uploads/predictions', { method: 'POST', body: formData, headers: { 'X-Client-Owner-Id': owner } });
    return String(payload.data.imageUrl);
  }

  return {
    moments: createMomentsApi(request, endpointBaseUrl),
    async engagementRequest(path = '', body) {
      return request(`/api/mobile/engagement${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    async dailyRequest(path = '', body) {
      return request(`/api/mobile/daily${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    uploadSubmissionImage: uploadOwnedPhoto,
    async transitionDutyShift(id, action, note = '') {
      await request(`/api/mobile/operations/shifts/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: { note } });
    },

    async transitionCollectionTask(id, action, note = '') {
      await request(`/api/mobile/operations/tasks/${encodeURIComponent(id)}/${action}`, { method: 'POST', body: { note } });
    },

    async checkSchema() {
      const payload = await request('/api/health/db');
      const ok = payload.status === 'ok';
      return {
        ok,
        missingTables: [],
        message: ok ? 'Backend PostgreSQL đã sẵn sàng.' : `Backend PostgreSQL chưa sẵn sàng: ${payload.status ?? 'unknown'}`,
      };
    },

    getOperatingReadiness(data) {
      return readiness(data);
    },

    async signIn(role, email, password) {
      const payload = await request('/api/auth/login', { method: 'POST', body: { email: email.trim(), password } });
      const user = normalizeUser(payload.user ?? {}, endpointBaseUrl);
      if (user.status === 'pending') throw new Error('Tài khoản tình nguyện viên đang chờ admin phê duyệt.');
      if (user.status !== 'active') throw new Error('Tài khoản không được phép đăng nhập');
      if (user.role !== role) {
        await setToken('');
        throw new Error(LOGIN_FAILURE_MESSAGE);
      }
      await setToken(String(payload.token ?? ''));
      await storage.setItem(LAST_USER_KEY, JSON.stringify(user));
      return user;
    },

    async signUp(name, email, password, role, profile) {
      const payload = await request('/api/auth/register', {
        method: 'POST',
        body: { name: name.trim(), email: email.trim(), password, role, ...profile },
      });
      if (payload.token) await setToken(String(payload.token));
      return normalizeUser(payload.user ?? {}, endpointBaseUrl);
    },

    async loadFaculties() {
      const payload = await request('/api/catalog/faculties');
      return (payload.data ?? []).map((row: Row) => ({
        code: String(row.code ?? ''),
        name: String(row.name ?? ''),
        status: row.status === 'inactive' ? 'inactive' : 'active',
        sortOrder: Number(row.sortOrder ?? row.sort_order ?? 0),
      }));
    },

    async updateProfile(profile) {
      const payload = await request('/api/users/me/profile', { method: 'PATCH', body: profile });
      return normalizeUser(payload.user ?? {}, endpointBaseUrl);
    },

    async updatePassword(_email, currentPassword, newPassword) {
      await request('/api/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
      await setToken('');
      onSessionExpired?.();
    },

    async requestPasswordRecovery(email) {
      const result = await request('/api/auth/forgot-password', { method: 'POST', body: { email: email.trim() } });
      return String(result.message);
    },

    async resetPassword(email, code, newPassword) {
      await request('/api/auth/reset-password', { method: 'POST', body: { email: email.trim(), code: code.trim(), newPassword } });
    },

    async signOut() {
      const endedToken = await getToken();
      // Forget the session on the phone first, so a slow network or a closed app cannot bring it back.
      await setToken('');
      if (!endedToken) return;
      try {
        await request('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${endedToken}` } });
      } catch (error) {
        if ((error as { status?: number }).status !== 401) throw error;
      }
    },

    async loadSessionProfile() {
      if (!(await getToken())) return undefined;
      try {
        const payload = await request('/api/auth/me');
        const user = normalizeUser(payload.user ?? {}, endpointBaseUrl);
        await storage.setItem(LAST_USER_KEY, JSON.stringify(user));
        return user;
      } catch (error) {
        if (!isTemporaryFailure(error)) throw error;
        const cached = await storage.getItem(LAST_USER_KEY);
        if (cached) return JSON.parse(cached) as UserProfile;
        throw error;
      }
    },

    async loadInitialData(profile) {
      let payload: Row;
      let offlineCached = false;
      const cacheKey = `ecoloop_initial_data_v1_${encodeURIComponent(profile.id)}`;
      try {
        payload = await request('/api/mobile/initial-data');
        if (payload.currentUser?.id && payload.currentUser.id !== profile.id) throw Object.assign(new Error('Tài khoản đã thay đổi.'), { status: 409 });
        await storage.setItem(cacheKey, JSON.stringify(payload)).catch(() => undefined);
      } catch (error) {
        if (!isTemporaryFailure(error)) throw error;
        const cached = await storage.getItem(cacheKey);
        if (!cached) throw error;
        payload = JSON.parse(cached);
        offlineCached = true;
      }
      const proofImages = (payload.proofImages ?? []).map((row: Row) => normalizeProofImage(row, endpointBaseUrl));
      const currentUser = payload.currentUser ? normalizeUser(payload.currentUser, endpointBaseUrl) : undefined;
      const users = (payload.users ?? []).map((row: Row) => normalizeUser(row, endpointBaseUrl));
      const usersWithCurrent = currentUser
        ? [currentUser, ...users.filter((item: UserProfile) => item.id !== currentUser.id)]
        : users;
      const submissions = attachProofImagesToSubmissions(
        (payload.submissions ?? []).map((row: Row) => mapSubmissionRow(row)),
        proofImages
      );
      const predictions = (payload.predictions ?? []).map((row: Row) => normalizePrediction(row, endpointBaseUrl));
      const pointTransactions = (payload.pointTransactions ?? []).map((row: Row) => mapPointHistoryRow(row));
      const rewardRedemptions = (payload.rewardRedemptions ?? []).map((row: Row) => mapRewardRedemptionRow(row));
      const qrScanLogs = (payload.qrScanLogs ?? []).map((row: Row) => mapQrScanLogRow(row));
      return {
        offlineCached,
        currentUser,
        dutyShifts: payload.dutyShifts ?? [],
        collectionTasks: payload.collectionTasks ?? [],
        users: usersWithCurrent,
        stations: (payload.stations ?? []).map((row: Row) => mapBinRow(row)),
        wasteTypes: (payload.wasteTypes ?? []).map((row: Row) => mapWasteTypeRow(row)),
        predictions: profile.role === 'student' ? predictions.filter((item: PredictionRecord) => item.userId === profile.id) : predictions,
        submissions: profile.role === 'student' ? submissions.filter((item: RecyclingSubmission) => item.userId === profile.id) : submissions,
        pointTransactions: profile.role === 'student' ? pointTransactions.filter((item: EcoPointTransaction) => item.userId === profile.id) : pointTransactions,
        feedbacks: (payload.feedbacks ?? []).map((row: Row) => mapFeedbackRow(row)),
        missions: (payload.missions ?? []).map((row: Row) => mapMissionRow(row)),
        rewards: (payload.rewards ?? []).map((row: Row) => mapRewardRow(row)),
        rewardRedemptions: profile.role === 'student' ? rewardRedemptions.filter((item: RewardRedemption) => item.userId === profile.id) : rewardRedemptions,
        proofImages,
        qrScanLogs: profile.role === 'student' ? [] : qrScanLogs,
        avatarOptions: (payload.avatarOptions ?? []).map((row: Row) => normalizeAvatar(row, endpointBaseUrl)).filter((item: AvatarPreset) => item.status === 'active'),
      };
    },

    async updateAvatar(_userId, avatarKey) {
      const payload = await request('/api/mobile/users/me/avatar', { method: 'PATCH', body: { avatarKey } });
      return normalizeUser(payload.user ?? payload.data ?? {}, endpointBaseUrl);
    },

    async uploadAvatarPhoto(imageUri) {
      const formData = new FormData();
      formData.append('file', { uri: imageUri, name: 'avatar.jpg', type: 'image/jpeg' } as any);
      const payload = await request('/api/mobile/users/me/avatar/photo', { method: 'POST', body: formData });
      return normalizeUser(payload.user ?? {}, endpointBaseUrl);
    },

    async deleteAvatarPhoto() {
      const payload = await request('/api/mobile/users/me/avatar/photo', { method: 'DELETE' });
      return normalizeUser(payload.user ?? {}, endpointBaseUrl);
    },

    async createSubmission(_userId, input) {
      const clientOwnerId = input.clientOwnerId || _userId;
      const localPhoto = isLocalImageUri(input.proofImageUrl);
      const proofImageUrl = localPhoto ? await uploadOwnedPhoto(input.proofImageUrl!, clientOwnerId) : input.proofImageUrl;
      const body = {
        ...input,
        clientOwnerId,
        ...(proofImageUrl ? { proofImageUrl: toBackendRelativeAssetPath(proofImageUrl, endpointBaseUrl) } : {}),
      };
      const payload = await request('/api/mobile/recycling-submissions', { method: 'POST', body });
      return mapSubmissionRow(payload.data ?? {});
    },

    async uploadSubmissionPhoto(input) {
      const upload = await uploadPredictionImage({
        className: '',
        confidence: 0,
        source: 'upload',
        imageUri: input.imageUri,
        imageName: input.imageName,
        mimeType: input.mimeType,
      } as SavePredictionInput);
      const imageUrl = String(upload.imageUrl ?? '').trim();
      if (!imageUrl) throw new Error('Không lưu được ảnh rác lên máy chủ.');
      return imageUrl;
    },

    async saveAiPrediction(_userId, input) {
      let payloadInput = input;
      if (!payloadInput.imageUrl && isLocalImageUri(payloadInput.imageUri)) {
        const upload = await uploadPredictionImage(payloadInput);
        payloadInput = {
          ...payloadInput,
          imageUrl: String(upload.imageUrl ?? ''),
          thumbnailUrl: String(upload.thumbnailUrl ?? upload.imageUrl ?? ''),
          imageName: String(upload.imageName ?? payloadInput.imageName ?? 'waste-capture.jpg'),
        };
      }
      const payload = await request('/api/mobile/predictions', { method: 'POST', body: payloadInput });
      return normalizePrediction(payload.data ?? {}, endpointBaseUrl);
    },

    async markSubmissionScanned(qrToken, _volunteerId, stationId) {
      const payload = await request('/api/mobile/recycling-submissions/scan', { method: 'POST', body: { qrToken, stationId } });
      const data = payload.data ?? {};
      const proofImages = data.proofImage ? [normalizeProofImage(data.proofImage, endpointBaseUrl)] : [];
      return {
        result: String(data.result ?? 'INVALID_TOKEN') as QRScanOutcome['result'],
        submission: data.submission ? attachProofImagesToSubmissions([mapSubmissionRow(data.submission)], proofImages)[0] : undefined,
        note: String(data.note ?? ''),
      };
    },

    async confirmSubmission(submissionId, actualQuantity, _volunteerId, volunteerNote) {
      const payload = await request(`/api/mobile/recycling-submissions/${encodeURIComponent(submissionId)}/confirm`, {
        method: 'POST',
        body: { actualQuantity, note: volunteerNote ?? '' },
      });
      const data = payload.data ?? {};
      if (data.status === 'PENDING_REVIEW') throw new Error('Giao dịch vượt ngưỡng và đã được chuyển đến quản trị viên kiểm tra.');
      return {
        submission: data.submission ? mapSubmissionRow(data.submission) : fallbackSubmission(String(data.submissionId ?? submissionId), 'POINT_CONFIRMED'),
        point: data.point ? mapPointHistoryRow(data.point) : fallbackPoint(String(data.submissionId ?? submissionId), Number(data.points ?? 0)),
      };
    },

    async rejectSubmission(submissionId, _volunteerId, volunteerNote) {
      const payload = await request(`/api/mobile/recycling-submissions/${encodeURIComponent(submissionId)}/reject`, {
        method: 'POST',
        body: { note: volunteerNote ?? '' },
      });
      return (payload.data?.submission ? mapSubmissionRow(payload.data.submission) : fallbackSubmission(submissionId, 'REJECTED'));
    },

    async requestReview(submissionId, _volunteerId, volunteerNote) {
      const payload = await request(`/api/mobile/recycling-submissions/${encodeURIComponent(submissionId)}/review`, {
        method: 'POST',
        body: { note: volunteerNote ?? '' },
      });
      return (payload.data?.submission ? mapSubmissionRow(payload.data.submission) : fallbackSubmission(submissionId, 'PENDING_REVIEW'));
    },

    async attachProofImage(submissionId, input) {
      const formData = new FormData();
      const uri = input.imageUri ?? input.imageUrl ?? '';
      formData.append('note', input.note ?? '');
      formData.append('file', { uri, name: input.fileName ?? 'proof.jpg', type: input.mimeType ?? 'image/jpeg' } as any);
      const payload = await request(`/api/mobile/recycling-submissions/${encodeURIComponent(submissionId)}/proof`, {
        method: 'POST',
        body: formData,
      });
      return normalizeProofImage(payload.data ?? {}, endpointBaseUrl);
    },

    async submitFeedback(_user, input) {
      const payload = await request('/api/mobile/feedback', { method: 'POST', body: input });
      return mapFeedbackRow(payload.data ?? {});
    },

    async requestReward(_userId, reward) {
      const payload = await request('/api/mobile/reward-redemptions', { method: 'POST', body: { rewardId: reward.id } });
      const batch = payload.data ?? {};
      return {
        ...mapRewardRedemptionRow({ ...batch, status: batch.status ?? 'pending', rewardId: reward.id, rewardLabel: reward.title, costPoints: batch.totalPoints ?? reward.costPoints }),
        qrToken: batch.qrToken,
        expiresAt: batch.expiresAt ? new Date(batch.expiresAt) : undefined,
        totalPoints: Number(batch.totalPoints ?? reward.costPoints),
      };
    },
    async requestRewardBatch(userId, items, rewardCatalog) {
      const payload = await request('/api/mobile/reward-redemptions', { method: 'POST', body: { items } });
      const batch = payload.data ?? {};
      const normalizedItems = items.map(item => {
        const reward = rewardCatalog.find(row => row.id === item.rewardId);
        const quantity = Math.max(1, Number(item.quantity) || 1);
        const pointsEach = Number(reward?.costPoints || 0);
        return { rewardId: item.rewardId, rewardLabel: reward?.title || item.rewardId, quantity, pointsEach, pointsTotal: quantity * pointsEach };
      });
      return {
        ...mapRewardRedemptionRow({ ...batch, userId, rewardId: normalizedItems[0]?.rewardId, rewardLabel: normalizedItems.map(item => item.quantity > 1 ? `${item.rewardLabel} x${item.quantity}` : item.rewardLabel).join(', '), costPoints: batch.totalPoints ?? normalizedItems.reduce((sum, item) => sum + item.pointsTotal, 0), status: batch.status ?? 'pending' }),
        qrToken: batch.qrToken,
        expiresAt: batch.expiresAt ? new Date(batch.expiresAt) : undefined,
        totalPoints: Number(batch.totalPoints ?? normalizedItems.reduce((sum, item) => sum + item.pointsTotal, 0)),
        items: normalizedItems,
      };
    },
    async scanRewardRedemption(qrToken) {
      const payload = await request('/api/mobile/reward-redemptions/scan', { method: 'POST', body: { qrToken } });
      return payload.data ?? {};
    },
    async cancelRewardRedemption(batchId) {
      const payload = await request(`/api/mobile/reward-redemptions/${encodeURIComponent(batchId)}/cancel`, {
        method: 'POST',
        body: { note: 'Sinh viên hủy mã đổi thưởng' },
      });
      return mapRewardRedemptionRow(payload.data ?? {});
    },
  };
}
