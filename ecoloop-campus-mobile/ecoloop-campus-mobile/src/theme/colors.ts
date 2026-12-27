/**
 * Bảng màu dùng chung với trang quản trị (frontend/.../admin.css).
 * Đổi màu ở đây thì đổi cả bên web để hai sản phẩm vẫn là một.
 */
export const colors = {
  // Mặt phẳng
  canvas: '#f2f5f1',
  surface: '#ffffff',
  surfaceSunken: '#f7f9f6',
  line: '#dfe6df',
  lineStrong: '#c5d0c7',

  // Chữ trên nền sáng
  ink: '#15231c',
  ink2: '#44554b',
  ink3: '#5f7067',

  // Xanh thương hiệu
  forest950: '#0a1a14',
  forest900: '#0d2119',
  forest800: '#143126',
  forest700: '#1c4636',
  forest600: '#1b5e45',
  forest500: '#237656',
  forest100: '#e2eee6',
  lime: '#c3ee52',

  // Chữ và đường kẻ trên nền xanh đậm
  onForest: '#f2f5f1',
  onForest2: '#b4c6bb',
  lineOnForest: '#29493b',

  // Trạng thái
  danger: '#b3261e',
  dangerSoft: '#fcefed',
  dangerLine: '#f0c9c4',
  warn: '#8a5200',
  warnSoft: '#fdf4e1',
  warnLine: '#ecd6a8',
  ok: '#17683f',
  okSoft: '#e9f5ee',
  okLine: '#bfe0cc',
  info: '#234fa8',
  infoSoft: '#edf2fd',
  infoLine: '#c8d7f5',

  // Huy chương bảng xếp hạng
  gold: '#F6B83F',

  // --- Tên cũ, chỉ còn để các màn hình chưa chuyển xong biên dịch được. ---
  pink: '#f2f5f1',
  coral: '#1b5e45',
  coralDark: '#1c4636',
  cream: '#ffffff',
  green: '#1b5e45',
  mint: '#e9f5ee',
  leaf: '#bfe0cc',
  muted: '#5f7067',
  white: '#ffffff',
  ecoPink: '#f2f5f1',
  ecoNav: '#ffffff',
  ecoBlue: '#e2eee6',
  ecoCardShadow: '#dfe6df',
  ecoDarkBlue: '#1c4636',
  ecoPill: '#f7f9f6',
  ecoWhite: '#ffffff',
  bgPink: '#f2f5f1',
};

/** Màu dữ liệu của bốn nhóm thùng. Luôn đi kèm nhãn chữ, không dùng làm màu trạng thái. */
export const binGroupColors = {
  organic: '#2ca87f',
  recycle: '#4680ff',
  hazard: '#e58a00',
  remain: '#6b7280',
};

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 16,
  pill: 999,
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
