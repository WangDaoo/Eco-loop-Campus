import { BIN_GROUPS, getPredictionGroup } from "../data/wasteConfig";

const safeNumber = value => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const dayKey = date => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
const dayLabel = date => `${String(date.getDate()).padStart(2, "0")}/${String(date.getMonth() + 1).padStart(2, "0")}`;

/**
 * Gộp các dòng theo ngày thật (giờ địa phương) trong `days` ngày gần nhất, tính cả hôm nay.
 * Dòng không có thời gian hợp lệ hoặc nằm ngoài khoảng sẽ bị bỏ qua.
 */
export function buildDailySeries(rows, { days = 7, now = new Date(), getDate, getValue = () => 1 }) {
  const buckets = Array.from({ length: days }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (days - 1 - index));
    return { key: dayKey(date), label: dayLabel(date), value: 0 };
  });
  const byKey = new Map(buckets.map(bucket => [bucket.key, bucket]));

  (Array.isArray(rows) ? rows : []).forEach(row => {
    const raw = row && getDate(row);
    const date = raw ? new Date(raw) : null;
    const bucket = date && !Number.isNaN(date.getTime()) ? byKey.get(dayKey(date)) : null;
    if (bucket) bucket.value += safeNumber(getValue(row));
  });

  const values = buckets.map(bucket => bucket.value);
  return { labels: buckets.map(bucket => bucket.label), values, total: values.reduce((sum, value) => sum + value, 0) };
}

/** Số lượt quét và tỷ lệ của từng nhóm thùng, giữ đúng thứ tự nhóm trong cấu hình. */
export function buildGroupShares(predictions) {
  const rows = (Array.isArray(predictions) ? predictions : []).filter(Boolean);
  const counts = rows.reduce((acc, item) => {
    const label = getPredictionGroup(item);
    acc[label] = (acc[label] || 0) + 1;
    return acc;
  }, {});

  return BIN_GROUPS.map(group => {
    const count = counts[group.label] || 0;
    return { ...group, count, share: rows.length ? Math.round((count / rows.length) * 100) : 0 };
  });
}
