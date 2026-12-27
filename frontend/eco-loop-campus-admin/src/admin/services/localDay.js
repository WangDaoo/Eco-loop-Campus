const DAY_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const pad = number => String(number).padStart(2, "0");

/**
 * Ngày theo giờ địa phương, dạng yyyy-mm-dd.
 * Không dùng toISOString(): hàm đó quy về giờ UTC nên lượt quét trước 7 giờ sáng ở Việt Nam bị tính sang hôm trước.
 */
export function localDayKey(value) {
  if (!value) return "";
  if (typeof value === "string" && DAY_ONLY.test(value)) return value;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Giờ địa phương dạng yyyy-mm-dd HH:mm, sắp xếp được khi mở bằng Excel. */
export function localDateTime(value) {
  const day = localDayKey(value);
  if (!day) return "";
  if (value === day) return day;
  const date = new Date(value);
  return `${day} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
