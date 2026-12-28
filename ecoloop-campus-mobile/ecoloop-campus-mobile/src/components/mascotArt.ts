/**
 * Nét vẽ của linh vật quả chanh, dùng chung cho mọi màn hình.
 * Bản web nằm ở frontend/eco-loop-campus-admin/src/admin/components/EcoMascot.js: đổi hình ở đây thì đổi cả bên đó.
 * Toạ độ theo khung vẽ gốc: thân nằm trong khoảng x 87–661, y 163–607.
 */
export const mascotColors = {
  outline: '#3f7a2a',
  ink: '#2e6166',
  skin: '#f3fffd',
  shade: '#c8ecdf',
  cheek: '#c5e6ab',
  leaf: '#aee765',
  leafLight: '#c9f58d',
  vein: '#3d7d4e',
};

export const BODY =
  'M360 163C430 160 500 165 540 195 580 225 595 260 605 298 640 315 661 340 661 368c0 28-16 47-39 56 0 46-22 86-62 126-40 40-110 57-185 57S230 590 190 548C150 505 130 470 127 424 100 412 87 392 87 368c0-33 23-56 56-71 17-42 47-82 87-105 35-20 80-26 130-29z';
export const BODY_SHADE = 'M60 380C90 560 250 600 380 596 520 592 640 520 680 330L720 660H40z';
export const BODY_SHINE = 'M196 236C222 206 258 192 292 188';
export const PORES: ReadonlyArray<readonly [number, number, number, number]> = [
  [196, 452, 7, 5],
  [222, 492, 5, 4],
  [548, 440, 7, 5],
  [520, 480, 5, 4],
  [560, 250, 6, 5],
  [532, 222, 5, 4],
  [616, 372, 6, 5],
  [130, 356, 6, 5],
];

export const LEAF_LEFT = 'M362 172C352 128 322 84 272 78 244 75 232 96 240 118 254 156 312 172 362 172z';
export const LEAF_RIGHT = 'M362 172C366 118 396 66 452 56 484 51 500 74 490 100 472 146 412 170 362 172z';
export const LEAF_LEFT_LIGHT = 'M362 172C352 128 322 84 272 78 290 112 324 150 362 172z';
export const LEAF_RIGHT_LIGHT = 'M362 172C366 118 396 66 452 56 440 92 404 142 362 172z';
export const LEAF_VEINS = 'M362 170C376 134 402 100 440 84M362 170C344 140 316 114 282 104';

export const FEET = [
  'M236 610C236 580 346 580 346 612 346 648 318 656 292 656S236 646 236 610z',
  'M402 612C402 580 512 580 512 610 512 646 482 656 456 656S402 648 402 612z',
];

/** Một vòng tròn trơn, hở ở cổ tay để liền vào thân. Gốc toạ độ là tâm bàn tay; tay phải là hình soi gương. */
export const ARM = 'M-60 47C-61 22 -61 7 -58 -10C-52 -41 -31 -58.5 -3 -58.5C32 -58.5 58 -34 58 -4C58 22 40 39 22 55C15 62 9 69 4.5 76';
export const ARM_SHINE = 'M-25 -34C-12 -43 5 -43 16 -37';
/** Khớp vai của tay trái, tính từ tâm bàn tay. Vẫy tay là xoay quanh điểm này. */
export const SHOULDER = { x: -28, y: 62 };

export type ArmPose = { x: number; y: number; deg: number };
export type ArmPoseName = 'rest' | 'lean' | 'wave' | 'cover' | 'peek' | 'cheer' | 'sad';

/** Vị trí tâm bàn tay và góc xoay. 0 độ là tư thế che mắt. */
export const armPoses: Record<ArmPoseName, { left: ArmPose; right: ArmPose }> = {
  rest: { left: { x: 112, y: 452, deg: -146 }, right: { x: 636, y: 452, deg: 146 } },
  // Hai tay vắt qua mép khung đăng nhập
  lean: { left: { x: 190, y: 566, deg: 160 }, right: { x: 558, y: 566, deg: -160 } },
  wave: { left: { x: 112, y: 452, deg: -146 }, right: { x: 622, y: 222, deg: 62 } },
  cover: { left: { x: 293, y: 328, deg: 0 }, right: { x: 455, y: 328, deg: 0 } },
  peek: { left: { x: 293, y: 328, deg: 0 }, right: { x: 524, y: 440, deg: -4 } },
  cheer: { left: { x: 126, y: 222, deg: -62 }, right: { x: 622, y: 222, deg: 62 } },
  sad: { left: { x: 268, y: 470, deg: 30 }, right: { x: 480, y: 470, deg: -30 } },
};

export type MascotEyes = 'open' | 'happy' | 'sad';
export type MascotMouth = 'wavy' | 'smile' | 'open' | 'sad' | 'oh';
export type MascotCap = 'student' | 'volunteer';

/** Khuôn mặt được vẽ to hơn 1,14 lần quanh tâm này. */
export const FACE_TRANSFORM = 'translate(374 338) scale(1.14) translate(-374 -322)';
/** Tâm hai mắt sau khi phóng; chớp mắt là bóp dẹt quanh điểm này. */
export const EYES_CENTER = { x: 374, y: 317.5 };
/** Gốc hai chiếc lá khi linh vật đội mũ. */
export const CAP_LEAF_ROOT: Record<MascotCap, { x: number; y: number }> = {
  student: { x: 363.4, y: 108.4 },
  volunteer: { x: 363.4, y: 62.4 },
};
export const CAP_LEAF_SCALE = 0.7;
