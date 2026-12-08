import { requestBackend } from "./supabaseStore";

const messages = {
  MISSION_HAS_PROGRESS:
    "Nhiệm vụ đã có tiến độ. Hãy tạo nhiệm vụ mới để đổi điều kiện hoặc mức thưởng.",
  APPEAL_ALREADY_REVIEWED: "Khiếu nại đã được xử lý. Hãy tải lại dữ liệu.",
  POINT_BALANCE_WOULD_BE_NEGATIVE: "Điều chỉnh này làm số điểm còn lại âm.",
  STOCK_WOULD_BE_INVALID:
    "Số lượng xuất vượt tồn kho hoặc số dư vượt giới hạn.",
  INVALID_STOCK_MOVEMENT:
    "Hãy nhập số lượng khác 0. Quà chưa theo dõi kho cần khai báo tồn đầu.",
  INVALID_DAILY_NUMBER: "Số lượng và điểm phải là số nguyên hợp lệ.",
};

export async function dailyRequest(path = "", body) {
  try {
    return await requestBackend(
      `/api/admin/daily${path}`,
      body === undefined ? {} : { method: "POST", body },
    );
  } catch (error) {
    throw new Error(messages[error.message] || error.message);
  }
}
