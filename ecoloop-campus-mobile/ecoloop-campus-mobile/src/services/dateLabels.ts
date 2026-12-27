// Một cách ghi ngày giờ cho cả app. Tự ghép chuỗi vì Intl trên Hermes và trên Node
// cho ra dấu phân cách khác nhau ("27-12" và "27/12").

function two(value: number) {
  return String(value).padStart(2, '0');
}

function toDate(value: string | Date) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** 27/12/2026 */
export function formatDate(value: string | Date) {
  const date = toDate(value);
  return date ? `${two(date.getDate())}/${two(date.getMonth() + 1)}/${date.getFullYear()}` : '';
}

/** 17:05 27/12/2026 */
export function formatDateTime(value: string | Date) {
  const date = toDate(value);
  return date ? `${two(date.getHours())}:${two(date.getMinutes())} ${formatDate(date)}` : '';
}

/** 17:05 27/12, dùng khi năm đã rõ từ ngữ cảnh */
export function formatShortDateTime(value: string | Date) {
  const date = toDate(value);
  return date
    ? `${two(date.getHours())}:${two(date.getMinutes())} ${two(date.getDate())}/${two(date.getMonth() + 1)}`
    : '';
}

/** 15:20 – 20:20, 27/12. Ca qua đêm thì ghi đủ ngày cho cả hai đầu. */
export function formatTimeRange(start: string | Date, end: string | Date) {
  const from = toDate(start);
  const to = toDate(end);
  if (!from || !to) return [formatShortDateTime(start), formatShortDateTime(end)].filter(Boolean).join(' – ');
  if (formatDate(from) !== formatDate(to)) return `${formatShortDateTime(from)} – ${formatShortDateTime(to)}`;
  const clock = (date: Date) => `${two(date.getHours())}:${two(date.getMinutes())}`;
  return `${clock(from)} – ${clock(to)}, ${two(from.getDate())}/${two(from.getMonth() + 1)}`;
}
