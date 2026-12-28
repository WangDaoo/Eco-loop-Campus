/**
 * Bảng màu gốc của app: hồng, san hô, xanh da trời, xanh đậm, kem, bạc hà.
 * Khối và nút giữ đúng mã màu của bản đầu. Chữ trên nền san hô dùng xanh đậm,
 * chữ san hô cỡ nhỏ dùng sắc đậm hơn, để đạt độ tương phản 4,5:1.
 * Trang quản trị web dùng bảng màu riêng trong admin.css.
 */
export const colors = {
  // Mặt phẳng
  canvas: '#ffdcd2',
  surface: '#ffffff',
  surfaceSunken: '#f1f8fc',
  panel: '#fff7eb',
  panelLine: '#f3dcc6',
  line: '#d9eaf4',
  lineStrong: '#8db4c2',

  // Chữ trên nền sáng
  ink: '#26332d',
  ink2: '#2a525e',
  ink3: '#56615c',

  // Xanh đậm: ví điểm, mục đang chọn, biểu tượng
  brand: '#3b6c7a',
  brandEdge: '#2a525e',
  onBrand: '#ffffff',
  onBrand2: '#b4effd',

  // San hô: khối nổi bật và nút chính (accent), chữ và liên kết (actionText)
  accent: '#f47c65',
  accentPressed: '#f7937f',
  onAccent: '#1f3a44',
  actionText: '#b53826',
  actionSoft: '#ffe9e2',

  // Xanh da trời: khối nhiệm vụ, ví ở trang đổi quà
  sky: '#7ce3fc',
  skyEdge: '#5bbcdc',
  skySoft: '#dcf3f9',
  skySoftEdge: '#aee0eb',

  // Bạc hà: hàng thao tác ở trang cá nhân
  fresh: '#cbf9e4',

  // Xanh lá: lựa chọn đang bật, tiến độ
  leafStrong: '#267a4c',

  // Thanh điều hướng dưới
  nav: '#f7a293',
  navActive: '#ffd8d0',

  // Trạng thái
  danger: '#a61b2b',
  dangerSoft: '#fde8ea',
  dangerLine: '#f2bcc3',
  warn: '#8a5200',
  warnSoft: '#fff1cf',
  warnLine: '#f0d08c',
  ok: '#20693f',
  okSoft: '#dff5e4',
  okLine: '#b3dfc1',
  info: '#1d5a8a',
  infoSoft: '#e4f4fb',
  infoLine: '#b5dcec',

  // Màn mở app. Trùng với splashscreen_background của Android để không nháy màu.
  splash: '#f9d8cf',

  // Huy chương bảng xếp hạng
  gold: '#F6B83F',
};

/** Màu dữ liệu của bốn nhóm thùng. Luôn đi kèm nhãn chữ, không dùng làm màu trạng thái. */
export const binGroupColors = {
  organic: '#2ca87f',
  recycle: '#4680ff',
  hazard: '#e58a00',
  remain: '#6b7280',
};

export const radius = {
  sm: 12,
  md: 18,
  lg: 26,
  xl: 34,
  pill: 999,
};

/** Viền đáy dày làm khối và nút nổi lên. Nút khi bấm thì lún xuống đúng bằng viền này. */
export const EDGE = 4;

/** Khối trắng nổi trên nền hồng: viền xanh rất nhạt, đáy dày. */
export const raised = {
  borderWidth: 2,
  borderColor: colors.surfaceSunken,
  borderBottomWidth: EDGE,
  borderBottomColor: colors.line,
};

/** Nhịp khoảng cách 4 px. */
export const space = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

/** Vùng chạm tối thiểu cho mọi nút và hàng bấm được. */
export const TOUCH_TARGET = 48;
