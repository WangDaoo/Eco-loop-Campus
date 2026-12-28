import type { RecyclingSubmission, RewardScanResult, SubmissionStatus, UserProfile } from '../types';

type SubmissionLike = Pick<RecyclingSubmission, 'binId' | 'status' | 'expiredAt' | 'verifiedBy'>;

function timeOf(value: Date | string | undefined) {
  if (!value) return Number.NaN;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

export function isSubmissionQrExpired(submission: Pick<RecyclingSubmission, 'expiredAt'>, now = new Date()) {
  const expiresAt = timeOf(submission.expiredAt);
  return Number.isFinite(expiresAt) && expiresAt <= now.getTime();
}

/**
 * A volunteer may only confirm, reject or request review for a QR they scanned themselves
 * (the backend raises SUBMISSION_ACTOR_MISMATCH otherwise). Admins may act on any submission.
 */
export function canVolunteerActOnSubmission(
  submission: Pick<RecyclingSubmission, 'verifiedBy'>,
  volunteer: Pick<UserProfile, 'id' | 'role'>
) {
  if (volunteer.role === 'admin') return true;
  return !submission.verifiedBy || submission.verifiedBy === volunteer.id;
}

/**
 * Submissions still waiting at the volunteer's duty station.
 * CREATED codes disappear once their QR expires (the backend will refuse them),
 * while QR_SCANNED ones stay so the volunteer can finish the review they started.
 */
export function getPendingDutySubmissions<T extends SubmissionLike>(submissions: T[], dutyStationId: string, now = new Date()) {
  if (!dutyStationId) return [];
  return submissions.filter(item => {
    if (item.binId !== dutyStationId) return false;
    if (item.status === 'QR_SCANNED') return true;
    return item.status === 'CREATED' && !isSubmissionQrExpired(item, now);
  });
}

/**
 * Mã đối chiếu: 6 ký tự cuối của mã QR. Sinh viên thấy nó dưới mã QR, tình nguyện viên thấy nó
 * trong danh sách chờ và gõ nó khi camera không quét được.
 */
export function submissionShortCode(qrToken: string) {
  return qrToken.replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase();
}

/** Lượt đang chờ tại trạm ứng với mã đối chiếu; không trả gì nếu có hai lượt trùng mã. */
export function findPendingByShortCode<T extends SubmissionLike & Pick<RecyclingSubmission, 'qrToken'>>(
  submissions: T[],
  dutyStationId: string,
  value: string,
  now = new Date()
) {
  const code = value.trim().toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) return undefined;
  const matches = getPendingDutySubmissions(submissions, dutyStationId, now).filter(
    item => submissionShortCode(item.qrToken) === code
  );
  return matches.length === 1 ? matches[0] : undefined;
}

/** Trạng thái để hiển thị: mã chưa ai quét mà đã quá hạn thì không còn "chờ tình nguyện viên" nữa. */
export function displaySubmissionStatus(
  submission: Pick<RecyclingSubmission, 'status' | 'expiredAt'>,
  now = new Date()
): SubmissionStatus {
  return submission.status === 'CREATED' && isSubmissionQrExpired(submission, now) ? 'EXPIRED' : submission.status;
}

/** Lượt còn chờ tình nguyện viên quét hoặc quyết định. */
export function isWaitingForVolunteer(submission: Pick<RecyclingSubmission, 'status' | 'expiredAt'>, now = new Date()) {
  const status = displaySubmissionStatus(submission, now);
  return status === 'CREATED' || status === 'QR_SCANNED';
}

/**
 * Giới hạn số lượng tối đa mỗi lần gửi, theo đơn vị.
 * Đơn vị gram (g) cho phép số lớn hơn vì một lần có thể gửi hàng chục nghìn gram.
 * Các đơn vị còn lại (cái, kg, …) giới hạn ở 999 để tránh nhập nhầm.
 */
export function quantityMax(unit: string | undefined): number {
  return unit === 'g' ? 99999 : 999;
}

/** Lời nhắc sau khi quét mã đổi thưởng: trao quà gì, cho ai, đã trừ bao nhiêu điểm. */
export function rewardHandoverMessage(result: RewardScanResult) {
  const gifts = (result.items ?? []).map(item => `${item.title} (${item.quantity})`).join(', ');
  const points = result.pointsSpent ? `Đã trừ ${result.pointsSpent.toLocaleString('vi-VN')} điểm.` : 'Điểm đã được trừ.';
  if (!gifts) return `${points} Yêu cầu đổi thưởng đã được xác nhận.`;
  return `Trao cho ${result.studentName || 'sinh viên'}: ${gifts}.\n${points}`;
}
