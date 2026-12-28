/**
 * Phép tính cho cảnh đăng nhập: kích thước theo màn hình và lịch ném rác.
 * Tách khỏi phần vẽ để kiểm thử được bằng số.
 */
import type { binGroupColors } from '../theme/colors';

export type BinGroup = keyof typeof binGroupColors;
export type TossItem = 'bottle' | 'battery' | 'banana' | 'cup';

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** Chỗ mà biểu mẫu đăng nhập cần để hiện trọn, không phải cuộn. */
const FORM_HEIGHT = 474;
/** Chiều cao linh vật đội mũ, tính ở đơn vị 1. */
const MASCOT_HEIGHT = 182;
/** Tên app và khẩu hiệu ở góc trên. */
const BRAND_HEIGHT = 34;
const TAGLINE_HEIGHT = 128;

export type LoginSceneLayout = {
  width: number;
  centerX: number;
  /** Mép trên của khung đăng nhập khi bàn phím đóng. */
  panelTop: number;
  /** Mép trên của khung đăng nhập khi bàn phím mở. */
  compactTop: number;
  /** Mọi hình trong cảnh nhân với số này. Điện thoại rộng 411 dp là 1. */
  unit: number;
  /** Linh vật thu nhỏ lại khi bàn phím mở. */
  compactScale: number;
  showBrand: boolean;
  showTagline: boolean;
};

export function loginSceneLayout({
  width,
  height,
  insetTop,
  insetBottom,
  fontScale = 1,
}: {
  width: number;
  height: number;
  insetTop: number;
  insetBottom: number;
  /** Cỡ chữ người dùng chọn trong máy: chữ to thì biểu mẫu cao thêm. */
  fontScale?: number;
}): LoginSceneLayout {
  const tallest = width >= 600 ? height * 0.52 : 430;
  const formHeight = FORM_HEIGHT * (1 + 0.36 * Math.max(fontScale - 1, 0));
  const panelTop = Math.round(clamp(height - formHeight - insetBottom, insetTop + 150, Math.max(tallest, insetTop + 150)));
  const room = panelTop - insetTop;
  const unit = clamp(Math.min(width / 411, room / (MASCOT_HEIGHT + 4)), 0.6, 1.5);
  const compactTop = Math.min(panelTop, Math.round(insetTop + 146));
  return {
    width,
    centerX: width / 2,
    panelTop,
    compactTop,
    unit,
    compactScale: Math.min(1, (compactTop - insetTop - 4) / (MASCOT_HEIGHT * unit)),
    showBrand: room >= MASCOT_HEIGHT * unit + BRAND_HEIGHT,
    showTagline: room >= MASCOT_HEIGHT * unit + TAGLINE_HEIGHT,
  };
}

/** Khoảng cách từ giữa màn hình tới từng thùng, độ to, và đáy thùng nằm trên mép khung bao nhiêu. */
export const binSpots: Record<BinGroup, { x: number; scale: number; lift: number }> = {
  organic: { x: -167, scale: 0.52, lift: 14 },
  recycle: { x: -113, scale: 0.56, lift: 6 },
  hazard: { x: 113, scale: 0.56, lift: 6 },
  remain: { x: 167, scale: 0.52, lift: 14 },
};

/** Thứ tự phân loại, luân phiên hai tay. */
export const tosses: ReadonlyArray<{ item: TossItem; bin: BinGroup; side: -1 | 1 }> = [
  { item: 'bottle', bin: 'recycle', side: -1 },
  { item: 'battery', bin: 'hazard', side: 1 },
  { item: 'banana', bin: 'organic', side: -1 },
  { item: 'cup', bin: 'remain', side: 1 },
];

const TURN = 2.6;
export const LOOP_SECONDS = TURN * tosses.length;
/** Mốc thời gian trong một lượt ném, tính bằng giây. */
const RAISE_FROM = 0.15;
const RELEASE = 0.55;
const LAND = 1.4;
/** Lúc vật đang bay giữa đường: dùng làm hình tĩnh khi người dùng tắt chuyển động. */
export const STILL_CLOCK = 0.98 / LOOP_SECONDS;

export type Track = { inputRange: number[]; outputRange: number[]; extrapolate: 'clamp' };

/** Đổi các cặp [giây, giá trị] thành khoảng nội suy của đồng hồ chung chạy từ 0 đến 1. */
function track(points: ReadonlyArray<readonly [number, number]>): Track {
  return {
    inputRange: points.map(([second]) => second / LOOP_SECONDS),
    outputRange: points.map(([, value]) => value),
    extrapolate: 'clamp',
  };
}

const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - (2 - 2 * p) ** 2 / 2);
const steps = (count: number) => Array.from({ length: count + 1 }, (_, i) => i / count);

/** Tay nhấc lên để ném rồi hạ xuống mép khung: 0 là vắt trên mép, 1 là giơ cao. */
export function armRaiseTrack(side: -1 | 1): Track {
  const points: Array<readonly [number, number]> = [[0, 0]];
  tosses.forEach((toss, index) => {
    if (toss.side !== side) return;
    const start = index * TURN;
    steps(5).forEach(p => points.push([start + RAISE_FROM + p * (RELEASE - RAISE_FROM), ease(p)]));
    steps(5).forEach(p => points.push([start + 0.85 + p * 0.45, 1 - ease(p)]));
  });
  return track(points);
}

/** Đường bay của một vật: vọt lên theo parabol từ bàn tay rồi rơi vào giữa thùng. */
export function flightTracks(index: number, from: { x: number; y: number }, to: { x: number; y: number }, arc: number) {
  const start = index * TURN;
  const samples = steps(12);
  const at = (p: number) => start + RELEASE + p * (LAND - RELEASE);
  return {
    x: track(samples.map(p => [at(p), from.x + (to.x - from.x) * p] as const)),
    y: track(samples.map(p => [at(p), from.y + (to.y - from.y) * p - 4 * arc * p * (1 - p)] as const)),
    turn: track([
      [at(0), 0],
      [at(1), 1],
    ]),
    // Hiện ra trong bàn tay đang giơ lên, tắt khi đã khuất sau thành thùng.
    show: track([
      [start + RELEASE - 0.2, 0],
      [start + RELEASE - 0.05, 1],
      [at(1) - 0.02, 1],
      [at(1), 0],
    ]),
  };
}

/** Nắp thùng mở đón vật rồi sập lại: 0 đóng, 1 mở. */
export function lidTrack(index: number): Track {
  const land = index * TURN + LAND;
  return track([
    [land - 0.5, 0],
    [land - 0.32, 1.12],
    [land - 0.24, 1],
    [land + 0.04, 1],
    [land + 0.18, 0],
  ]);
}

/** Dấu đúng nảy lên trên thùng khi vật vào đúng chỗ. */
export function badgeTrack(index: number): Track {
  const land = index * TURN + LAND;
  return track([
    [land + 0.12, 0],
    [land + 0.27, 1.18],
    [land + 0.38, 1],
    [land + 0.95, 1],
    [land + 1.12, 0],
  ]);
}

/** Mắt linh vật nhìn theo vật đang bay: -1 trái, 1 phải. */
export function gazeTrack(): Track {
  const points: Array<readonly [number, number]> = [[0, 0]];
  tosses.forEach((toss, index) => {
    const start = index * TURN;
    points.push([start + RAISE_FROM, 0], [start + RELEASE, toss.side], [start + LAND + 0.5, toss.side], [start + LAND + 0.8, 0]);
  });
  return track(points);
}

/** Nét lên xuống êm như sóng cho nhịp thở, lá đung đưa, mây trôi. */
export function waveTrack(amount: number, phase = 0): Track {
  const samples = steps(16);
  return {
    inputRange: samples,
    outputRange: samples.map(p => Math.sin((p + phase) * Math.PI * 2) * amount),
    extrapolate: 'clamp',
  };
}

/** Góc đích gần nhất, để tay không quay cả vòng khi đổi tư thế. */
export function nearestAngle(current: number, target: number) {
  return target + 360 * Math.round((current - target) / 360);
}
