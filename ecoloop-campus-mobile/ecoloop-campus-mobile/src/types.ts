export type RootStackParamList = {
  Engagement: undefined;
  Moments: undefined;
  DailyTools: { submissionId?: string; segment?: 'notifications' | 'exchange' | 'drafts' } | undefined;
  Splash: undefined;
  Login: undefined;
  /** Vai trò đang chọn ở màn đăng nhập, để người dùng không phải chọn lại. */
  Register: { role?: 'student' | 'volunteer' } | undefined;
  CompleteProfile: undefined;
  /** `Duty` chỉ có trong ứng dụng của tình nguyện viên. */
  MainTabs: { screen: 'Duty' } | undefined;
  History: undefined;
  Rewards: undefined;
  Leaderboard: undefined;
  About: undefined;
};

export type StudentTabParamList = {
  Home: undefined;
  Rewards: undefined;
  Submit: { focusFeedback?: boolean; stationId?: string } | undefined;
  Map: undefined;
  Profile: undefined;
};

export type VolunteerTabParamList = {
  Duty: undefined;
  Scanner: { submissionId?: string } | undefined;
  History: undefined;
  Profile: undefined;
};

export type MainTabParamList = StudentTabParamList & VolunteerTabParamList;

export type UserRole = 'student' | 'volunteer' | 'admin';

export type UserProfile = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  group: string;
  points: number;
  status: 'active' | 'locked' | 'pending' | 'rejected';
  avatarKey?: string;
  avatarUrl?: string;
  studentCode?: string;
  facultyCode?: string;
  facultyName?: string;
  phoneNumber?: string;
  badges?: string[];
  hasGreenStudentBadge?: boolean;
  profileCompleted?: boolean;
  requiresProfileCompletion?: boolean;
};

export type Faculty = {
  code: string;
  name: string;
  status: 'active' | 'inactive';
  sortOrder: number;
};

export type StudentProfileInput = {
  studentCode: string;
  facultyCode: string;
  phoneNumber: string;
};

export type AvatarPreset = {
  key: string;
  label: string;
  imageUrl?: string;
  background: string;
  tile: string;
  accent: string;
  face: string;
  status: 'active' | 'inactive';
  sortOrder: number;
};

export type BinStation = {
  id: string;
  name: string;
  binGroup: string;
  location: string;
  building: string;
  floor: string;
  qrCode: string;
  status: 'open' | 'full' | 'maintenance' | 'closed';
  capacity: number;
  latitude?: number;
  longitude?: number;
  mapX?: number;
  mapY?: number;
};

export type WasteType = {
  id: string;
  name: string;
  unit: 'item' | 'kg' | 'g';
  pointPerUnit: number;
  recycleMethod: string;
  status: 'active' | 'inactive';
};

export type SubmissionStatus =
  | 'CREATED'
  | 'QR_SCANNED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'PENDING_REVIEW'
  | 'POINT_PENDING'
  | 'POINT_CONFIRMED'
  | 'EXPIRED'
  | 'LOCKED';

export type RecyclingSubmission = {
  id: string;
  userId: string;
  binId: string;
  wasteTypeId: string;
  quantity: number;
  unit: WasteType['unit'];
  qrToken: string;
  status: SubmissionStatus;
  createdAt: Date;
  expiredAt: Date;
  predictionId?: string;
  correctedClass?: string;
  correctedWasteTypeId?: string;
  proofImage?: ProofImage;
  verifiedBy?: string;
  verifiedAt?: Date;
  actualQuantity?: number;
  volunteerNote?: string;
  pointsPerUnitSnapshot?: number;
  riskReasons?: string[];
};

export type CreateSubmissionInput = {
  clientRequestId?: string;
  clientOwnerId?: string;
  binId: string;
  wasteTypeId: string;
  quantity: number;
  proofImageUrl?: string;
  proofImageHash?: string;
  predictionId?: string;
};

export type CreateFeedbackInput = {
  clientRequestId?: string;
  clientOwnerId?: string;
  stationId?: string;
  type: Feedback['type'];
  message: string;
};

export type CreateProofImageInput = {
  imageUrl?: string;
  imageUri?: string;
  fileName?: string;
  mimeType?: string;
  imageHash?: string;
  verificationCode?: string;
  note?: string;
  status?: ProofImage['status'];
};

export type PredictionSource = 'upload' | 'camera';

export type PredictionStatus = 'pending' | 'approved' | 'rejected';

export type PredictionRecord = {
  id: string;
  className: string;
  confidence: number;
  source: PredictionSource;
  timestamp: Date;
  binGroup: string;
  status: PredictionStatus;
  userId?: string;
  binId?: string;
  imageName?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
};

export type SavePredictionInput = {
  className: string;
  confidence: number;
  source: PredictionSource;
  binId?: string;
  imageUri?: string;
  imageName?: string;
  mimeType?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
};

export type EcoPointTransaction = {
  id: string;
  userId: string;
  submissionId?: string;
  points: number;
  type: 'earn' | 'spend' | 'adjust';
  status: 'pending' | 'confirmed' | 'rejected';
  description: string;
  source?: string;
  createdAt: Date;
};

export type Mission = {
  id: string;
  title: string;
  description: string;
  current: number;
  target: number;
  /** How the target is counted; absent when it is an amount of waste. */
  progressUnit?: 'lượt' | 'ngày';
  rewardPoints: number;
  actionLabel: string;
  completed: boolean;
  status: 'active' | 'completed' | 'expired';
};


export type UserMission = {
  id: string;
  userId: string;
  missionId: string;
  current: number;
  completed: boolean;
  status: Mission['status'];
};
export type Reward = {
  id: string;
  title: string;
  description: string;
  categoryId?: string;
  categoryName?: string;
  costPoints: number;
  status: 'active' | 'inactive';
  color: string;
  stock?: number;
};

export type RewardRedemption = {
  id: string;
  userId: string;
  rewardId: string;
  rewardLabel: string;
  costPoints: number;
  status: 'requested' | 'rejected' | 'pending' | 'fulfilled' | 'expired' | 'cancelled';
  requestedAt: Date;
  reviewedAt?: Date;
  adminNote?: string;
  qrToken?: string;
  expiresAt?: Date;
  totalPoints?: number;
  items?: Array<{ rewardId: string; rewardLabel: string; quantity: number; pointsEach: number; pointsTotal: number }>;
};

export type Feedback = {
  id: string;
  userId: string;
  stationId?: string;
  type: 'bin_full' | 'qr_error' | 'wrong_sorting' | 'damage' | 'other';
  message: string;
  status: 'new' | 'in_progress' | 'resolved' | 'rejected';
  adminNote?: string;
  createdAt: Date;
};

export type ProofImage = {
  id: string;
  submissionId: string;
  uploadedBy?: string;
  imageUrl: string;
  imageHash?: string;
  status: 'pending' | 'accepted' | 'rejected';
  verificationCode?: string;
  note?: string;
};

export type QRScanResult =
  | 'SUCCESS'
  | 'EXPIRED'
  | 'ALREADY_USED'
  | 'INVALID_TOKEN'
  | 'WRONG_STATION'
  | 'INVALID_ROLE'
  | 'SUSPECTED_FRAUD';

export type QRScanLog = {
  id: string;
  qrToken: string;
  scannedBy: string;
  stationId?: string;
  result: QRScanResult;
  note: string;
  scannedAt: Date;
};

export type QRScanOutcome = {
  result: QRScanResult;
  submission?: RecyclingSubmission;
  note: string;
};

/** Kết quả quét mã đổi thưởng. Máy chủ cũ có thể chưa gửi tên sinh viên và danh sách quà. */
export type RewardScanResult = {
  id?: string;
  status?: string;
  pointsSpent?: number;
  studentId?: string;
  studentName?: string | null;
  items?: { title: string; quantity: number }[];
};

export type DutyShift = {
  id: string;
  volunteerId: string;
  binId: string;
  binName: string;
  startsAt: string;
  endsAt: string;
  status: 'scheduled' | 'checked_in' | 'completed' | 'cancelled';
  note: string;
};

export type CollectionTask = {
  id: string;
  binId: string;
  binName: string;
  assignedTo: string;
  taskType: 'collection' | 'maintenance';
  status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
  dueAt: string;
  note: string;
};
