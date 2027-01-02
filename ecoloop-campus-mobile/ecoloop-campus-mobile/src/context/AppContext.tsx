import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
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
  RewardScanResult,
  SavePredictionInput,
  StudentProfileInput,
  UserProfile,
  WasteType
} from '../types';
import { createBackendMobileStore, isConnectionError, isSessionExpiredError } from '../services/backendMobileStore';
import { resolveWalletPoints } from '../services/walletPoints';
import { resolveRemoteHydrationState } from './remoteHydration';
import { deviceOutbox } from '../services/deviceOutbox';
import { OutboxItem } from '../services/outboxQueue';
import type { MomentsApi } from '../services/momentsApi';

type SyncSource = 'backend';

type AppContextValue = {
  moments: MomentsApi;
  engagementRequest: (path?: string, body?: Record<string, unknown>) => Promise<Record<string, any>>;
  dailyRequest: (path?: string, body?: Record<string, unknown>) => Promise<Record<string, any>>;
  outbox: OutboxItem[];
  saveDraft: (kind: OutboxItem['kind'], input: CreateSubmissionInput | CreateFeedbackInput) => Promise<void>;
  syncDrafts: () => Promise<void>;
  removeDraft: (id: string) => Promise<void>;
  retryDraft: (id: string) => Promise<void>;
  dutyShifts: DutyShift[];
  collectionTasks: CollectionTask[];
  transitionDutyShift: (id: string, action: 'check-in' | 'check-out', note?: string) => Promise<void>;
  transitionCollectionTask: (id: string, action: 'start' | 'complete', note?: string) => Promise<void>;
  currentUser: UserProfile;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** Vừa đăng nhập đúng, đang chờ linh vật ăn mừng xong mới chuyển vào app. */
  welcoming: boolean;
  /** Đã tải dữ liệu thành công ít nhất một lần trong phiên này. */
  hasLoadedData: boolean;
  syncSource: SyncSource;
  syncError: string;
  /** Tải lại dữ liệu ngay, dùng cho kéo xuống để làm mới và nút thử lại. */
  refresh: () => Promise<void>;
  users: UserProfile[];
  points: number;
  pointTransactions: EcoPointTransaction[];
  aiPredictions: PredictionRecord[];
  submissions: RecyclingSubmission[];
  stations: BinStation[];
  wasteTypes: WasteType[];
  missions: Mission[];
  rewards: Reward[];
  rewardRedemptions: RewardRedemption[];
  qrScanLogs: QRScanLog[];
  feedbacks: Feedback[];
  avatarOptions: AvatarPreset[];
  faculties: Faculty[];
  dutyStationId: string;
  signIn: (role: UserProfile['role'], email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string, role: UserProfile['role'], profile: StudentProfileInput) => Promise<UserProfile | undefined>;
  completeProfile: (profile: StudentProfileInput) => Promise<void>;
  signOut: () => Promise<void>;
  updateAvatar: (avatarKey: string) => Promise<void>;
  uploadAvatarPhoto: (imageUri: string) => Promise<void>;
  deleteAvatarPhoto: () => Promise<void>;
  updatePassword: (email: string, currentPassword: string, newPassword: string) => Promise<void>;
  requestReward: (reward: Reward) => Promise<boolean>;
  requestRewardBatch: (items: Array<{ rewardId: string; quantity: number }>) => Promise<boolean>;
  cancelRewardRedemption: (batchId: string) => Promise<boolean>;
  createSubmission: (input: CreateSubmissionInput) => Promise<RecyclingSubmission>;
  uploadSubmissionPhoto: (input: { imageUri: string; imageName?: string; mimeType?: string }) => Promise<string>;
  saveAiPrediction: (input: SavePredictionInput) => Promise<PredictionRecord | undefined>;
  submitFeedback: (input: CreateFeedbackInput) => Promise<Feedback | undefined>;
  setDutyStation: (stationId: string) => void;
  findSubmissionByQr: (qrToken: string) => RecyclingSubmission | undefined;
  markSubmissionScanned: (qrToken: string) => Promise<QRScanOutcome>;
  confirmSubmission: (submissionId: string, actualQuantity: number, volunteerNote?: string) => Promise<void>;
  rejectSubmission: (submissionId: string, volunteerNote?: string) => Promise<void>;
  requestReview: (submissionId: string, volunteerNote?: string) => Promise<void>;
  attachProofImage: (submissionId: string, input: CreateProofImageInput) => Promise<RecyclingSubmission | undefined>;
  scanRewardRedemption: (qrToken: string) => Promise<RewardScanResult>;
};

const AppContext = createContext<AppContextValue | undefined>(undefined);
const POLL_INTERVAL_MS = 5000;
const WELCOME_MS = 700;

const EMPTY_USER: UserProfile = {
  id: '',
  name: '',
  email: '',
  role: 'student',
  group: '',
  points: 0,
  status: 'active'
};

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function applyProofImage(items: RecyclingSubmission[], proofImage: ProofImage | undefined, submissionId?: string) {
  const targetId = proofImage?.submissionId ?? submissionId;
  if (!targetId) return items;
  return items.map(item => (item.id === targetId ? { ...item, proofImage } : item));
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const activeOwner = useRef('');
  const [outbox,setOutbox] = useState<OutboxItem[]>([]);
  const [currentUser, setCurrentUser] = useState<UserProfile>(EMPTY_USER);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [welcoming, setWelcoming] = useState(false);
  const [hasLoadedData, setHasLoadedData] = useState(false);
  const [syncSource, setSyncSource] = useState<SyncSource>('backend');
  const [syncError, setSyncError] = useState('');
  const [aiPredictions, setAiPredictions] = useState<PredictionRecord[]>([]);
  const [submissions, setSubmissions] = useState<RecyclingSubmission[]>([]);
  const [pointTransactions, setPointTransactions] = useState<EcoPointTransaction[]>([]);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [rewardRedemptions, setRewardRedemptions] = useState<RewardRedemption[]>([]);
  const [qrScanLogs, setQrScanLogs] = useState<QRScanLog[]>([]);
  const [stations, setStations] = useState<BinStation[]>([]);
  const [wasteTypes, setWasteTypes] = useState<WasteType[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [avatarOptions, setAvatarOptions] = useState<AvatarPreset[]>([]);
  const [faculties, setFaculties] = useState<Faculty[]>([]);
  const [dutyStationId, setDutyStationId] = useState('');
  const [dutyShifts, setDutyShifts] = useState<DutyShift[]>([]);
  const [collectionTasks, setCollectionTasks] = useState<CollectionTask[]>([]);
  // Mỗi lần hydrate có số thứ tự; dữ liệu trả về muộn (đã có lần tải mới hơn,
  // vừa có thao tác ghi, hoặc đã đăng xuất) sẽ bị bỏ qua để không ghi đè state mới.
  const hydrationSequenceRef = useRef(0);
  const hydrationInFlightRef = useRef(0);
  const mutationVersionRef = useRef(0);
  const clearSessionState = useCallback((message = '') => {
    activeOwner.current = '';
    hydrationSequenceRef.current += 1;
    mutationVersionRef.current += 1;
    setOutbox([]);
    setDutyShifts([]);
    setCollectionTasks([]);
    setIsAuthenticated(false);
    setHasLoadedData(false);
    setCurrentUser(EMPTY_USER);
    setUsers([]);
    setAiPredictions([]);
    setSubmissions([]);
    setPointTransactions([]);
    setRewards([]);
    setRewardRedemptions([]);
    setQrScanLogs([]);
    setMissions([]);
    setFeedbacks([]);
    setAvatarOptions([]);
    setStations([]);
    setWasteTypes([]);
    setDutyStationId('');
    setSyncSource('backend');
    setSyncError(message);
  }, []);
  const expireSession = useCallback(() => clearSessionState('Hãy đăng nhập lại để tiếp tục.'), [clearSessionState]);
  const remoteStore = useMemo(() => createBackendMobileStore({ onSessionExpired: expireSession }), [expireSession]);
  const syncDrafts = useCallback(async () => {
    const owner = activeOwner.current;
    if (!owner) return;
    await deviceOutbox.flush(owner, () => activeOwner.current, {
      upload: (uri, id) => remoteStore.uploadSubmissionImage(uri,id),
      send: item => item.kind === 'submission'
        ? remoteStore.createSubmission(owner,item.payload as CreateSubmissionInput,[])
        : remoteStore.submitFeedback({ id:owner } as UserProfile,item.payload as CreateFeedbackInput),
    });
    const items = await deviceOutbox.list(owner);
    if (activeOwner.current === owner) setOutbox(items);
  },[remoteStore]);
  const saveDraft = async (kind: OutboxItem['kind'], input: CreateSubmissionInput | CreateFeedbackInput) => {
    const owner=activeOwner.current;
    await deviceOutbox.enqueue(owner,kind,input);
    if(activeOwner.current===owner) setOutbox(await deviceOutbox.list(owner));
    void syncDrafts().catch(error=>setSyncError(messageOf(error)));
  };
  const removeDraft = async (id:string) => { const owner=activeOwner.current; await deviceOutbox.remove(owner,id); if(activeOwner.current===owner)setOutbox(await deviceOutbox.list(owner)); };
  const retryDraft = async (id:string) => { await deviceOutbox.retry(activeOwner.current,id); await syncDrafts(); };

  useEffect(() => {
    let active = true;
    remoteStore.loadFaculties()
      .then(items => {
        if (active) setFaculties(items);
      })
      .catch(error => {
        if (active) setSyncError(messageOf(error));
      });
    return () => {
      active = false;
    };
  }, [remoteStore]);

  const markLocalMutation = () => {
    mutationVersionRef.current += 1;
  };

  const failRemoteMutation = (error: unknown): never => {
    const message = messageOf(error);
    if (isSessionExpiredError(error)) clearSessionState(message);
    // Chỉ đặt syncError cho lỗi kết nối/mạng/máy chủ; lỗi nghiệp vụ (4xx) không được hiện
    // trong thanh trạng thái mà ném thẳng để màn hình xử lý tại chỗ.
    else if (isConnectionError(error)) setSyncError(message);
    throw error instanceof Error ? error : new Error(message);
  };

  const hydrateRemoteData = useCallback(
    async (profile: UserProfile, options: { background?: boolean } = {}) => {
      // Polling nền không chồng thêm request khi lần tải trước chưa xong (mạng chậm).
      if (options.background && hydrationInFlightRef.current > 0) return;
      const sequence = ++hydrationSequenceRef.current;
      const mutationVersion = mutationVersionRef.current;
      const isStale = () => sequence !== hydrationSequenceRef.current || mutationVersion !== mutationVersionRef.current;
      hydrationInFlightRef.current += 1;
      try {
        const data = await remoteStore.loadInitialData(profile);
        if (activeOwner.current !== profile.id || isStale()) return;
        const state = resolveRemoteHydrationState(data, remoteStore.getOperatingReadiness(data));
        setUsers(state.users);
        const refreshedProfile = data.currentUser ?? state.users.find(item => item.id === profile.id);
        if (refreshedProfile) setCurrentUser(current => current.id === refreshedProfile.id ? { ...current, ...refreshedProfile } : current);
        setStations(state.stations);
        setWasteTypes(state.wasteTypes);
        setAiPredictions(state.predictions);
        setSubmissions(state.submissions);
        setPointTransactions(state.pointTransactions);
        setFeedbacks(state.feedbacks);
        setAvatarOptions(state.avatarOptions);
        setMissions(state.missions);
        setRewards(state.rewards);
        setRewardRedemptions(state.rewardRedemptions);
        setQrScanLogs(state.qrScanLogs);
        setDutyShifts(data.dutyShifts ?? []);
        setCollectionTasks(data.collectionTasks ?? []);
        setDutyStationId(state.dutyStationId);
        setHasLoadedData(true);
        setSyncSource(state.syncSource);
        setSyncError(data.offlineCached ? 'Đang xem dữ liệu đã lưu. Bản nháp sẽ được gửi khi kết nối trở lại.' : state.syncError);
        void syncDrafts().catch(error=>setSyncError(messageOf(error)));
      } catch (error) {
        if (activeOwner.current !== profile.id || isStale()) return;
        if (isSessionExpiredError(error)) {
          clearSessionState(messageOf(error));
          return;
        }
        // Giữ nguyên dữ liệu đã tải gần nhất: mất mạng tạm thời không được làm trống ví điểm, QR đang chờ hay danh sách trạm.
        setSyncSource('backend');
        setSyncError(messageOf(error));
      } finally {
        hydrationInFlightRef.current = Math.max(0, hydrationInFlightRef.current - 1);
      }
    },
    [clearSessionState, remoteStore, syncDrafts]
  );

  useEffect(() => {
    let active = true;
    async function loadSession() {
      setIsLoading(true);
      try {
        const profile = await remoteStore.loadSessionProfile();
        if (!active || !profile) return;
        if (profile.status !== 'active') {
          await remoteStore.signOut();
          setIsAuthenticated(false);
          setSyncError('Tài khoản đang chờ phê duyệt hoặc chưa được mở để sử dụng.');
          return;
        }
        activeOwner.current=profile.id;
        setCurrentUser(profile);
        setIsAuthenticated(true);
        if (!profile.requiresProfileCompletion) await hydrateRemoteData(profile);
      } catch (error) {
        if (active) setSyncError(messageOf(error));
      } finally {
        if (active) setIsLoading(false);
      }
    }
    loadSession();
    return () => {
      active = false;
    };
  }, [hydrateRemoteData, remoteStore]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || currentUser.requiresProfileCompletion) return undefined;
    const timer = setInterval(() => {
      void hydrateRemoteData(currentUser, { background: true });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [currentUser.id, currentUser.role, currentUser.requiresProfileCompletion, hydrateRemoteData, isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || !currentUser.id || currentUser.requiresProfileCompletion) return undefined;
    const subscription = AppState.addEventListener('change', nextState => {
      if (nextState === 'active') void hydrateRemoteData(currentUser, { background: true });
    });
    return () => {
      subscription.remove();
    };
  }, [currentUser.id, currentUser.role, currentUser.requiresProfileCompletion, hydrateRemoteData, isAuthenticated]);

  // Kéo để làm mới giữ nguyên một hàm khi điểm thay đổi, như vòng tự cập nhật ở trên.
  const currentUserRef = useRef(currentUser);
  currentUserRef.current = currentUser;
  const refresh = useCallback(async () => {
    if (!isAuthenticated || !currentUser.id || currentUser.requiresProfileCompletion) return;
    await hydrateRemoteData(currentUserRef.current);
  }, [hydrateRemoteData, isAuthenticated]);

  const points = useMemo(
    () => resolveWalletPoints({ profilePoints: currentUser.points, pointTransactions, syncSource }),
    [currentUser.points, pointTransactions, syncSource]
  );

  const signIn = async (role: UserProfile['role'], email: string, password: string) => {
    setIsLoading(true);
    try {
      const user = await remoteStore.signIn(role, email, password);
      activeOwner.current=user.id;
      // Vào app ngay thì màn đăng nhập biến mất trước khi linh vật kịp ăn mừng.
      if (!(await AccessibilityInfo.isReduceMotionEnabled())) {
        setWelcoming(true);
        await new Promise(resolve => setTimeout(resolve, WELCOME_MS));
      }
      setCurrentUser(user);
      setIsAuthenticated(true);
      if (!user.requiresProfileCompletion) await hydrateRemoteData(user);
    } finally {
      setWelcoming(false);
      setIsLoading(false);
    }
  };

  const signUp = async (name: string, email: string, password: string, role: UserProfile['role'], profile: StudentProfileInput) => {
    setIsLoading(true);
    try {
      const user = await remoteStore.signUp(name, email, password, role, profile);
      activeOwner.current=user.status==='active' ? user.id : '';
      if (user.status !== 'active') {
        setCurrentUser(user);
        setIsAuthenticated(false);
        setSyncSource('backend');
        setSyncError('Tài khoản tình nguyện viên đang chờ admin phê duyệt.');
        await remoteStore.signOut();
        return user;
      }
      setCurrentUser(user);
      setIsAuthenticated(true);
      await hydrateRemoteData(user);
      return user;
    } finally {
      setIsLoading(false);
    }
  };

  const signOut = async () => {
    // Store xóa token trên máy trước rồi mới báo máy chủ, nên màn hình về Đăng nhập ngay cả khi mạng chậm.
    const serverNotified = remoteStore.signOut();
    clearSessionState('');
    try {
      await serverNotified;
    } catch {
      // Token cục bộ đã được xóa trong store; lỗi mạng khi báo đăng xuất không được giữ người dùng ở lại phiên cũ.
    }
  };

  const updateAvatar = async (avatarKey: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để đổi avatar.');
      const nextUser = await remoteStore.updateAvatar(currentUser.id, avatarKey);
      markLocalMutation();
      setCurrentUser(nextUser);
      setUsers(items => items.map(item => (item.id === nextUser.id ? nextUser : item)));
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const uploadAvatarPhoto = async (imageUri: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập để tải ảnh đại diện lên.');
      const nextUser = await remoteStore.uploadAvatarPhoto(imageUri);
      markLocalMutation();
      setCurrentUser(nextUser);
      setUsers(items => items.map(item => (item.id === nextUser.id ? nextUser : item)));
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const deleteAvatarPhoto = async () => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập để xóa ảnh đại diện.');
      const nextUser = await remoteStore.deleteAvatarPhoto();
      markLocalMutation();
      setCurrentUser(nextUser);
      setUsers(items => items.map(item => (item.id === nextUser.id ? nextUser : item)));
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const updatePassword = async (email: string, currentPassword: string, newPassword: string) => {
    setIsLoading(true);
    try {
      if (!isAuthenticated) throw new Error('Đổi mật khẩu cần đăng nhập bằng tài khoản Eco-loop Campus.');
      await remoteStore.updatePassword(email, currentPassword, newPassword);
      // Máy chủ vô hiệu hoá phiên sau khi đổi mật khẩu → đăng xuất chủ động và hiện thông báo
      // thành công rõ ràng thay vì để phiên bị hết hạn với cảnh báo chung.
      const serverNotified = remoteStore.signOut();
      clearSessionState('Đã đổi mật khẩu. Hãy đăng nhập lại bằng mật khẩu mới.');
      // Mở khoá nút Đăng nhập ngay, không bắt người dùng chờ máy chủ trả lời lệnh đăng xuất.
      setIsLoading(false);
      try { await serverNotified; } catch { /* token cục bộ đã xoá; lỗi mạng không giữ người dùng lại */ }
    } finally {
      setIsLoading(false);
    }
  };

  const requestReward = async (reward: Reward) => {
    if (points < reward.costPoints) return false;
    try {
      if (!isAuthenticated) return false;
      const redemption = await remoteStore.requestReward(currentUser.id, reward);
      markLocalMutation();
      setRewardRedemptions(items => [redemption, ...items.filter(item => item.id !== redemption.id)]);
      return true;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const saveAiPrediction = async (input: SavePredictionInput) => {
    try {
      if (!isAuthenticated) return undefined;
      const prediction = await remoteStore.saveAiPrediction(currentUser.id, input);
      markLocalMutation();
      setAiPredictions(items => [prediction, ...items.filter(item => item.id !== prediction.id)]);
      return prediction;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const createSubmission = async (input: CreateSubmissionInput) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để tạo QR giao dịch.');
      const submission = await remoteStore.createSubmission(currentUser.id, input, wasteTypes);
      markLocalMutation();
      setSubmissions(items => [submission, ...items.filter(item => item.id !== submission.id)]);
      return submission;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const uploadSubmissionPhoto = async (input: { imageUri: string; imageName?: string; mimeType?: string }) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để lưu ảnh rác.');
      return await remoteStore.uploadSubmissionPhoto(input);
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const submitFeedback = async (input: CreateFeedbackInput) => {
    if (!input.message.trim()) return undefined;

    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để gửi phản hồi.');
      const feedback = await remoteStore.submitFeedback(currentUser, input);
      markLocalMutation();
      setFeedbacks(items => [feedback, ...items.filter(item => item.id !== feedback.id)]);
      await hydrateRemoteData(currentUser);
      return feedback;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const setDutyStation = (stationId: string) => {
    if (dutyShifts.some(shift => shift.binId === stationId && shift.status === 'checked_in')) setDutyStationId(stationId);
  };

  const transitionDutyShift = async (id: string, action: 'check-in' | 'check-out', note = '') => {
    try {
      await remoteStore.transitionDutyShift(id, action, note);
      await hydrateRemoteData(currentUser);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const transitionCollectionTask = async (id: string, action: 'start' | 'complete', note = '') => {
    try {
      await remoteStore.transitionCollectionTask(id, action, note);
      await hydrateRemoteData(currentUser);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const findSubmissionByQr = (qrToken: string) => submissions.find(item => item.qrToken.trim().toUpperCase() === qrToken.trim().toUpperCase());

  const markSubmissionScanned = async (qrToken: string): Promise<QRScanOutcome> => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để quét QR giao dịch.');
      const outcome = await remoteStore.markSubmissionScanned(qrToken, currentUser.id, dutyStationId);
      markLocalMutation();
      if (outcome.submission) setSubmissions(items => [outcome.submission!, ...items.filter(item => item.id !== outcome.submission!.id)]);
      return outcome;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const confirmSubmission = async (submissionId: string, actualQuantity: number, volunteerNote?: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để xác nhận QR.');
      const result = await remoteStore.confirmSubmission(submissionId, actualQuantity, currentUser.id, volunteerNote, wasteTypes);
      markLocalMutation();
      setSubmissions(items => [result.submission, ...items.filter(item => item.id !== result.submission.id)]);
      setPointTransactions(items => [result.point, ...items.filter(item => item.id !== result.point.id)]);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const rejectSubmission = async (submissionId: string, volunteerNote?: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để từ chối QR.');
      const submission = await remoteStore.rejectSubmission(submissionId, currentUser.id, volunteerNote);
      markLocalMutation();
      setSubmissions(items => [submission, ...items.filter(item => item.id !== submission.id)]);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const requestReview = async (submissionId: string, volunteerNote?: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để yêu cầu kiểm tra lại.');
      const submission = await remoteStore.requestReview(submissionId, currentUser.id, volunteerNote);
      markLocalMutation();
      setSubmissions(items => [submission, ...items.filter(item => item.id !== submission.id)]);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const attachProofImage = async (submissionId: string, input: CreateProofImageInput) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để lưu ảnh minh chứng.');
      const proofImage = await remoteStore.attachProofImage(submissionId, input);
      markLocalMutation();
      setSubmissions(items => applyProofImage(items, proofImage));
      // Tính trực tiếp từ dữ liệu hiện có: React có thể hoãn hàm cập nhật state nên không đọc kết quả từ bên trong nó.
      return applyProofImage(submissions, proofImage).find(item => item.id === submissionId);
    } catch (error) {
      failRemoteMutation(error);
    }
  };

  const completeProfile = async (profile: StudentProfileInput) => {
    setIsLoading(true);
    try {
      const nextUser = await remoteStore.updateProfile(profile);
      setCurrentUser(nextUser);
      setSyncError('');
      await hydrateRemoteData(nextUser);
    } finally {
      setIsLoading(false);
    }
  };

  const requestRewardBatch = async (items: Array<{ rewardId: string; quantity: number }>) => {
    try {
      if (!isAuthenticated || !items.length) return false;
      const redemption = await remoteStore.requestRewardBatch(currentUser.id, items, rewards);
      markLocalMutation();
      setRewardRedemptions(current => [redemption, ...current.filter(item => item.id !== redemption.id)]);
      return true;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const cancelRewardRedemption = async (batchId: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để hủy mã đổi thưởng.');
      const redemption = await remoteStore.cancelRewardRedemption(batchId);
      markLocalMutation();
      setRewardRedemptions(current => [redemption, ...current.filter(item => item.id !== redemption.id)]);
      await hydrateRemoteData(currentUser);
      return true;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const scanRewardRedemption = async (qrToken: string) => {
    try {
      if (!isAuthenticated) throw new Error('Cần đăng nhập backend để quét mã đổi thưởng.');
      const result = await remoteStore.scanRewardRedemption(qrToken);
      markLocalMutation();
      await hydrateRemoteData(currentUser);
      return result;
    } catch (error) {
      return failRemoteMutation(error);
    }
  };

  const value = useMemo(
    () => ({
      moments: remoteStore.moments,
      dailyRequest: remoteStore.dailyRequest,
      engagementRequest: remoteStore.engagementRequest,
      outbox,
      saveDraft,
      syncDrafts,
      removeDraft,
      retryDraft,
      dutyShifts,
      collectionTasks,
      transitionDutyShift,
      transitionCollectionTask,
      currentUser,
      users,
      isAuthenticated,
      isLoading,
      welcoming,
      hasLoadedData,
      syncSource,
      syncError,
      refresh,
      points,
      pointTransactions,
      aiPredictions,
      submissions,
      stations,
      wasteTypes,
      missions,
      rewards,
      feedbacks,
      avatarOptions,
      faculties,
      rewardRedemptions,
      qrScanLogs,
      dutyStationId,
      signIn,
      signUp,
      completeProfile,
      signOut,
      updateAvatar,
      uploadAvatarPhoto,
      deleteAvatarPhoto,
      updatePassword,
      requestReward,
      requestRewardBatch,
      cancelRewardRedemption,
      createSubmission,
      uploadSubmissionPhoto,
      saveAiPrediction,
      submitFeedback,
      setDutyStation,
      findSubmissionByQr,
      markSubmissionScanned,
      confirmSubmission,
      rejectSubmission,
      requestReview,
      attachProofImage,
      scanRewardRedemption
    }),
    [
      outbox,
      dutyShifts,
      collectionTasks,
      currentUser,
      users,
      isAuthenticated,
      isLoading,
      welcoming,
      hasLoadedData,
      syncSource,
      syncError,
      refresh,
      points,
      pointTransactions,
      aiPredictions,
      submissions,
      stations,
      wasteTypes,
      missions,
      rewards,
      feedbacks,
      avatarOptions,
      cancelRewardRedemption,
      faculties,
      rewardRedemptions,
      qrScanLogs,
      dutyStationId,
      updateAvatar,
      uploadAvatarPhoto,
      deleteAvatarPhoto,
      updatePassword
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useAppContext() {
  const value = useContext(AppContext);
  if (!value) throw new Error('useAppContext must be used within AppProvider');
  return value;
}
