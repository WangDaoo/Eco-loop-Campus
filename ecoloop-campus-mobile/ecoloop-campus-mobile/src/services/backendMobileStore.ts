import AsyncStorage from '@react-native-async-storage/async-storage';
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
  operationsRequest(kind: 'inventory' | 'work', path?: string, body?: Record<string, unknown>): Promise<Record<string, any>>;
  lifecycleRequest(kind: 'benefits' | 'recognition' | 'permissions', path?: string, body?: Record<string, unknown>): Promise<Record<string, any>>;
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
  createSubmission(userId: string, input: CreateSubmissionInput, wasteTypes: WasteType[]): Promise<RecyclingSubmission>;
  saveAiPrediction(userId: string, input: SavePredictionInput): Promise<PredictionRecord>;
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
  requestReward(userId: string, reward: Reward, pickupBinId?: string): Promise<RewardRedemption>;
  requestRewardBatch(userId: string, items: Array<{ rewardId: string; quantity: number }>, rewards: Reward[]): Promise<RewardRedemption>;
  scanRewardRedemption(qrToken: string): Promise<{ id: string; status: string; pointsSpent: number; studentId: string }>;
  cancelRewardRedemption(batchId: string): Promise<RewardRedemption>;
};

const DEFAULT_API_URL = 'http://10.0.2.2:8000';
const TOKEN_KEY = 'ecoloop_backend_token';
const LAST_USER_KEY = 'ecoloop_last_verified_user';
export function isTemporaryFailure(error: unknown) {
  const status = Number((error as { status?: number })?.status || 0);
  return status === 0 || status >= 500 || status === 408 || status === 429;
}

function normalizedBaseUrl(baseUrl: string) {
  return baseUrl.replace(/\/+$/, '');
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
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
      OPERATION_PERMISSION_REQUIRED: "Bạn chưa có quyền nghiệp vụ còn hiệu lực tại điểm này.",
      INVALID_REDEMPTION_ACTOR: "Người thực hiện chưa có quyền phát quà tại nơi nhận.",
      POINTS_RESERVED: "Điểm đang được giữ cho yêu cầu nhận quà. Hủy yêu cầu trước khi giảm số dư.",
      STOCK_RESERVED: "Tồn kho đang được giữ cho người nhận, không thể giảm xuống dưới số đã giữ.",
      RETURN_PROCESS_REQUIRED: "Quà đã phát phải qua hồ sơ tiếp nhận và hoàn trả.",
      REWARD_OUT_OF_STOCK: "Quà đã hết hoặc đã được giữ hết. Hãy chọn quà khác.",
      INDEPENDENT_APPROVAL_REQUIRED: "Cần quản trị viên khác duyệt quyết định này.",
      SELF_AWARD_FORBIDDEN: "Không thể tự cấp hoặc tự duyệt quyền lợi cho bản thân.",
      SELF_SUBMISSION_FORBIDDEN: "Không thể tự xác minh đóng góp của bản thân.",
      AWARD_QUOTA_EXCEEDED: "Đã đạt hạn mức cấp của người nhận hoặc chương trình.",
      PROGRAM_OUTSIDE_WINDOW: "Chương trình chưa mở, đã đóng hoặc đã hết thời hạn.",
      PROGRAM_CLOSED: "Chương trình đã chốt hoặc thu hồi, không thể mở lại.",
      BADGE_BENEFIT_INELIGIBLE: "Danh hiệu không còn đủ điều kiện cho quyền lợi này.",
      INVALID_AWARD_STATUS: "Hồ sơ đã được xử lý hoặc không thể chuyển trạng thái này.",
      INVALID_RETURN_STATUS: "Hồ sơ trả cần được tiếp nhận trước khi duyệt, hoặc đã chốt.",
      RETURN_QUANTITY_EXCEEDED: "Số lượng trả vượt phần còn lại của lần nhận gốc.",
      RETURN_NOT_RESTOCKABLE: "Hàng chưa đủ điều kiện nhập lại tồn sử dụng được.",
      INVALID_RETURN_CONDITION: "Kết quả kiểm nhận phải phù hợp loại hàng vật lý, voucher hoặc dịch vụ.",
      PERIOD_NOT_ENDED: "Chỉ chốt kỳ sau thời điểm kết thúc.",
      RECOGNITION_NOT_READY: "Danh hiệu phải đang công bố và kỳ xét phải được chốt.",
      RECOGNITION_THRESHOLD_NOT_MET: "Bằng chứng của kỳ chưa đạt ngưỡng danh hiệu.",
      NO_RECOGNITION_EVIDENCE: "Người nhận chưa có hồ sơ trong kỳ đã chốt.",
      RECOGNITION_EVIDENCE_VOID: "Bằng chứng đã bị vô hiệu. Cần xác minh lại hồ sơ.",
      AWARD_ALREADY_ISSUED: "Người này đã có danh hiệu của phiên bản và kỳ xét đã chọn.",
      EXPLICIT_REISSUE_REQUIRED: "Muốn cấp lại, tạo bản cấp mới và chỉ rõ danh hiệu cũ.",
      CLIENT_REQUEST_CONFLICT: "Mã yêu cầu đã dùng cho nội dung khác. Hãy tải lại để kiểm tra.",
      INVALID_BULK_INPUT: "Chọn từ 1 đến 200 người và điền đủ thông tin đợt cấp.",
      DATA_CONFLICT: "Dữ liệu đã thay đổi hoặc còn được tham chiếu. Hãy tải lại và kiểm tra.",
      IMMUTABLE_RECOGNITION_RECORD: "Hồ sơ đã chốt được lưu nguyên bản. Hãy tạo phiên bản hoặc quyết định mới.",
      INVENTORY_LOCATION_REQUIRED: "Chọn kho hoặc điểm nhận đã được ánh xạ. Tồn chung không còn được sửa trực tiếp.",
      INVENTORY_INSUFFICIENT: "Kho đã chọn không còn đủ số khả dụng sau các khoản đang giữ.",
      INVENTORY_COUNTING: "Mặt hàng tại kho đang kiểm kê. Hãy chọn nơi khác hoặc chờ kết thúc kiểm kê.",
      INVENTORY_CUTOVER_IN_PROGRESS: "Đang chuyển sang quản lý kho theo điểm. Việc nhận quà tạm dừng, điểm chưa bị trừ.",
      INVENTORY_NOT_ACTIVE: "Kho đang chuẩn bị số đầu kỳ và chưa mở nghiệp vụ theo địa điểm.",
      INVENTORY_FORBIDDEN: "Bạn không có quyền còn hiệu lực cho thao tác tại kho này.",
      INVENTORY_UNTRACKED_STOCK: "Mặt hàng chưa có số kiểm đếm. Cần xác nhận số đầu kỳ trước khi cấp.",
      INVENTORY_OPENING_MISMATCH: "Số phân bổ chưa khớp tổng đầu kỳ hoặc còn số cần hủy trước khi trở về chuẩn bị.",
      INVENTORY_ALREADY_ACTIVE: "Đã chuyển sang tồn theo kho. Các thay đổi tiếp theo cần chứng từ nhập hoặc kiểm kê.",
      INVENTORY_MAPPING_REQUIRED: "Cần ánh xạ ít nhất một điểm phát hoạt động trước khi chuyển kho.",
      INVENTORY_MAPPING_IMMUTABLE: "Điểm này đã được ánh xạ. Không đổi kho của lịch sử nhận quà.",
      INVENTORY_LOCATION_NOT_EMPTY: "Kho còn hàng hoặc phiếu chưa chốt. Hãy xử lý trước khi đóng kho.",
      INVENTORY_RETURN_INTAKE_REQUIRED: "Hàng trả cũ cần ghi nhận kho tiếp nhận trước khi nhập tồn.",
      INVENTORY_PICKUP_REQUIRED: "Chỉ điểm phát quà được ánh xạ với nơi nhận công khai.",
      INVALID_TRANSFER_STATUS: "Phiếu đã chuyển trạng thái. Hãy tải lại chứng từ.",
      TRANSFER_HOLD_EXPIRED: "Giữ hàng của phiếu đã hết hạn. Hủy phiếu và tạo đề nghị mới.",
      TRANSFER_RECEIPT_EXCEEDED: "Số thực nhận vượt phần còn lại đã xuất của phiếu.",
      TRANSFER_SHORTAGE_REVIEW_REQUIRED: "Cần ghi nhận rõ quyết định xử lý phần thiếu.",
      SELF_RECEIPT_FORBIDDEN: "Người giao không tự xác nhận nhận hàng; không tự tiếp nhận hàng trả của mình.",
      STOCKTAKE_EXPIRED: "Phiên kiểm kê đã hết hạn. Hủy phiên và mở đợt kiểm đếm mới.",
      STOCKTAKE_STALE: "Số sổ sách đã thay đổi. Cần kiểm đếm lại trước khi duyệt.",
      STOCKTAKE_COUNT_REQUIRED: "Cần ghi số đếm thực tế trước khi gửi người khác duyệt.",
      INVALID_STOCKTAKE_STATUS: "Phiên kiểm kê đã được xử lý. Hãy tải lại.",
      WORK_VERSION_CONFLICT: "Công việc vừa được cập nhật. Tải lại trước khi quyết định.",
      WORK_INVALID_ASSIGNEE: "Người được giao chưa đủ quyền, hoặc không đáp ứng yêu cầu duyệt độc lập.",
      WORK_ALREADY_ASSIGNED: "Công việc đã có người nhận. Quản trị có thể phân công lại với lý do.",
      WORK_FORBIDDEN: "Bạn không có quyền xử lý công việc này.",
      WORK_ALREADY_CLOSED: "Hồ sơ nguồn hoặc công việc đã được xử lý.",
      WORK_DOMAIN_ACTION_REQUIRED: "Hãy xử lý tại hồ sơ nghiệp vụ gốc; bảng việc không thay thế bước duyệt hoặc hoàn điểm.",
      CLIENT_REQUEST_REQUIRED: "Yêu cầu chưa đủ dữ liệu để chống gửi lặp. Hãy tải lại biểu mẫu.",
      OPENING_CANCELLED: "Chứng từ số đầu kỳ đã hủy. Dùng mã chứng từ mới khi nhập lại.",
  INVALID_REWARD_RECIPIENT: 'Người nhận không còn đủ điều kiện nhận quà. Hãy liên hệ quản trị viên.',
  SELF_REDEMPTION_FORBIDDEN: 'Không tự xác nhận xuất quà cho bản thân.',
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
};

function friendlyBackendErrorMessage(value: unknown) {
  const code = String(value ?? '').trim();
  return BACKEND_ERROR_MESSAGES[code] ?? code;
}

async function readError(response: { status?: number; json(): Promise<unknown> }) {
  try {
    const payload = (await response.json()) as Row;
    const message = payload.detail ?? payload.error ?? payload.message ?? payload.code;
    return friendlyBackendErrorMessage(message ?? `Backend chưa sẵn sàng (${response.status ?? 0})`);
  } catch {
    return `Backend chưa sẵn sàng (${response.status ?? 0})`;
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
}: { baseUrl?: string; fetcher?: FetchLike; storage?: StorageLike; initialToken?: string; onSessionExpired?: () => void } = {}): BackendMobileStore {
  const endpointBaseUrl = normalizedBaseUrl(baseUrl);
  let token = initialToken;

  async function getToken() {
    if (token) return token;
    token = (await storage.getItem(TOKEN_KEY)) ?? '';
    return token;
  }

  async function setToken(nextToken: string) {
    token = nextToken;
    if (nextToken) await storage.setItem(TOKEN_KEY, nextToken);
    else { await storage.removeItem(TOKEN_KEY); await storage.removeItem(LAST_USER_KEY); }
  }

  async function request(path: string, init: any = {}) {
    const headers: Record<string, string> = { ...(init.headers ?? {}) };
    if (init.body !== undefined && !(typeof FormData !== 'undefined' && init.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(init.body);
    }
    const currentToken = await getToken();
    if (currentToken) headers.Authorization = `Bearer ${currentToken}`;
    const response = await fetcher(`${endpointBaseUrl}${path}`, { ...init, headers });
    if (!response.ok) {
      const message = await readError(response);
      if (response.status === 401 && currentToken) {
        await setToken('');
        onSessionExpired?.();
      }
      throw Object.assign(new Error(message), { status: response.status || 0 });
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

  return {
    async operationsRequest(kind, path = '', body) {
      return request(`/api/mobile/${kind}${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    async lifecycleRequest(kind, path = '', body) {
      return request(`/api/mobile/${kind}${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    async engagementRequest(path = '', body) {
      return request(`/api/mobile/engagement${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    async dailyRequest(path = '', body) {
      return request(`/api/mobile/daily${path}`, body === undefined ? {} : { method: 'POST', body });
    },
    async uploadSubmissionImage(uri, owner) {
      const formData = new FormData();
      formData.append('file', { uri, name: 'waste-capture.jpg', type: 'image/jpeg' } as any);
      const payload = await request('/api/uploads/predictions', { method: 'POST', body: formData, headers: { 'X-Client-Owner-Id': owner } });
      return String(payload.data.imageUrl);
    },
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
      if (user.role !== role) throw new Error('Tài khoản này không thuộc vai trò đang chọn');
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
      try {
        await request('/api/auth/logout', { method: 'POST' });
      } catch (error) {
        if (await getToken()) throw error;
      } finally {
        await setToken('');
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
        submissions: profile.role === 'student' && !(currentUser ?? profile).capabilities?.includes('contribution.verify') ? submissions.filter((item: RecyclingSubmission) => item.userId === profile.id) : submissions,
        pointTransactions: profile.role === 'student' ? pointTransactions.filter((item: EcoPointTransaction) => item.userId === profile.id) : pointTransactions,
        feedbacks: (payload.feedbacks ?? []).map((row: Row) => mapFeedbackRow(row)),
        missions: (payload.missions ?? []).map((row: Row) => mapMissionRow(row)),
        rewards: (payload.rewards ?? []).map((row: Row) => mapRewardRow(row)),
        rewardRedemptions: profile.role === 'student' ? rewardRedemptions.filter((item: RewardRedemption) => item.userId === profile.id) : rewardRedemptions,
        proofImages,
        qrScanLogs: profile.role === 'student' && !(currentUser ?? profile).capabilities?.includes('contribution.verify') ? [] : qrScanLogs,
        avatarOptions: (payload.avatarOptions ?? []).map((row: Row) => normalizeAvatar(row, endpointBaseUrl)).filter((item: AvatarPreset) => item.status === 'active'),
      };
    },

    async updateAvatar(_userId, avatarKey) {
      const payload = await request('/api/mobile/users/me/avatar', { method: 'PATCH', body: { avatarKey } });
      return normalizeUser(payload.user ?? payload.data ?? {}, endpointBaseUrl);
    },

    async createSubmission(_userId, input) {
      let body = { ...input, clientOwnerId: input.clientOwnerId || _userId };
      if (isLocalImageUri(body.proofImageUrl)) {
        const formData = new FormData();
        formData.append('file', { uri: body.proofImageUrl, name: 'waste-capture.jpg', type: 'image/jpeg' } as any);
        const upload = await request('/api/uploads/predictions', { method: 'POST', body: formData, headers: { 'X-Client-Owner-Id': body.clientOwnerId } });
        body = { ...body, proofImageUrl: String(upload.data.imageUrl) };
      }
      const payload = await request('/api/mobile/recycling-submissions', { method: 'POST', body });
      return mapSubmissionRow(payload.data ?? {});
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
      return {
        result: String(data.result ?? 'INVALID_TOKEN') as QRScanOutcome['result'],
        submission: data.submission ? mapSubmissionRow(data.submission) : undefined,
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
      return mapProofImageRow(payload.data ?? {});
    },

    async submitFeedback(_user, input) {
      const payload = await request('/api/mobile/feedback', { method: 'POST', body: input });
      return mapFeedbackRow(payload.data ?? {});
    },

    async requestReward(_userId, reward, pickupBinId) {
      const payload = await request('/api/mobile/reward-redemptions', { method: 'POST', body: { rewardId: reward.id, ...(pickupBinId ? { pickupBinId } : {}) } });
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
        ...mapRewardRedemptionRow({ ...batch, userId, rewardId: normalizedItems[0]?.rewardId, rewardLabel: normalizedItems.map(item => `${item.rewardLabel} x${item.quantity}`).join(', '), costPoints: batch.totalPoints ?? normalizedItems.reduce((sum, item) => sum + item.pointsTotal, 0), status: batch.status ?? 'pending' }),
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
