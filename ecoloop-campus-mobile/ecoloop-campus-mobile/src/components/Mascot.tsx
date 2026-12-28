import React from 'react';
import Svg, { Circle, ClipPath, Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg';
import {
  ARM,
  ARM_SHINE,
  armPoses,
  BODY,
  BODY_SHADE,
  BODY_SHINE,
  CAP_LEAF_ROOT,
  CAP_LEAF_SCALE,
  FACE_TRANSFORM,
  FEET,
  LEAF_LEFT,
  LEAF_LEFT_LIGHT,
  LEAF_RIGHT,
  LEAF_RIGHT_LIGHT,
  LEAF_VEINS,
  mascotColors as c,
  PORES,
} from './mascotArt';
import type { ArmPose, ArmPoseName, MascotCap, MascotEyes, MascotMouth } from './mascotArt';

/** Các mảnh hình dưới đây phải nằm trong một thẻ Svg. Màn đăng nhập ghép chúng thành từng lớp để cử động riêng. */

export function MascotFeet() {
  return (
    <G fill={c.skin} stroke={c.outline} strokeWidth={22}>
      {FEET.map(path => (
        <Path key={path} d={path} />
      ))}
    </G>
  );
}

export function MascotLeaves() {
  return (
    <>
      <Path d={LEAF_LEFT} fill="none" stroke={c.outline} strokeWidth={38} strokeLinejoin="round" />
      <Path d={LEAF_RIGHT} fill="none" stroke={c.outline} strokeWidth={38} strokeLinejoin="round" />
      <Path d={LEAF_LEFT} fill={c.leaf} />
      <Path d={LEAF_RIGHT} fill={c.leaf} />
      <Path d={LEAF_RIGHT_LIGHT} fill={c.leafLight} />
      <Path d={LEAF_LEFT_LIGHT} fill={c.leafLight} />
      <Path d={LEAF_VEINS} fill="none" stroke={c.vein} strokeWidth={7} strokeLinecap="round" />
    </>
  );
}

export function MascotTorso() {
  return (
    <>
      <Defs>
        <RadialGradient id="mascotSkin" cx="42%" cy="30%" r="80%">
          <Stop offset="0" stopColor="#ffffff" />
          <Stop offset="0.55" stopColor={c.skin} />
          <Stop offset="1" stopColor="#d9f5ec" />
        </RadialGradient>
        <ClipPath id="mascotInside">
          <Path d={BODY} />
        </ClipPath>
      </Defs>
      <Path d={BODY} fill="none" stroke={c.outline} strokeWidth={42} strokeLinejoin="round" />
      <Path d={BODY} fill="url(#mascotSkin)" />
      <G clipPath="url(#mascotInside)">
        <Path d={BODY_SHADE} fill={c.shade} opacity={0.75} />
        <Path d={BODY_SHINE} fill="none" stroke="#ffffff" strokeWidth={16} strokeLinecap="round" />
        {PORES.map(([x, y, rx, ry]) => (
          <Ellipse key={`${x}-${y}`} cx={x} cy={y} rx={rx} ry={ry} fill={c.shade} />
        ))}
      </G>
    </>
  );
}

function Eye({ x, tilt }: { x: number; tilt: number }) {
  const side = tilt > 0 ? 1 : -1;
  return (
    <>
      <Ellipse cx={x} cy={304} rx={19} ry={27} transform={`rotate(${tilt} ${x} 304)`} fill={c.ink} />
      <Circle cx={x + (side > 0 ? 5 : -3)} cy={293} r={6.5} fill="#ffffff" />
      <Circle cx={x + (side > 0 ? -4 : 5)} cy={313} r={3.4} fill="#ffffff" opacity={0.75} />
    </>
  );
}

export function MascotEyesShape({ kind }: { kind: MascotEyes }) {
  return (
    <G transform={FACE_TRANSFORM}>
      {kind === 'happy' ? (
        <Path d="M272 312Q297 276 322 312M426 312Q451 276 476 312" fill="none" stroke={c.ink} strokeWidth={12} strokeLinecap="round" />
      ) : (
        <>
          <Eye x={297} tilt={24} />
          <Eye x={451} tilt={-24} />
        </>
      )}
      {kind === 'sad' ? (
        <Path d="M262 262Q286 250 304 246M486 262Q462 250 444 246" fill="none" stroke={c.ink} strokeWidth={9} strokeLinecap="round" />
      ) : null}
    </G>
  );
}

export function MascotFaceShape({ mouth }: { mouth: MascotMouth }) {
  const line = { fill: 'none', stroke: c.ink, strokeWidth: 10, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  return (
    <G transform={FACE_TRANSFORM}>
      <Ellipse cx={254} cy={344} rx={42} ry={27} transform="rotate(-6 254 344)" fill={c.cheek} />
      <Ellipse cx={494} cy={344} rx={42} ry={27} transform="rotate(6 494 344)" fill={c.cheek} />
      {mouth === 'wavy' ? <Path d="M338 322c17 2 25-10 36-13 11 4 17 14 32 12" {...line} /> : null}
      {mouth === 'smile' ? <Path d="M342 312Q374 344 406 312" {...line} /> : null}
      {mouth === 'sad' ? <Path d="M344 336Q374 304 404 336" {...line} /> : null}
      {mouth === 'oh' ? <Ellipse cx={374} cy={326} rx={13} ry={16} fill={c.ink} /> : null}
      {mouth === 'open' ? (
        <>
          <Path d="M332 306Q374 318 416 306C418 346 400 368 374 368S330 346 332 306z" fill={c.ink} />
          <Path d="M350 353C356 340 392 340 398 353 392 363 384 368 374 368S356 363 350 353z" fill="#f47c65" />
        </>
      ) : null}
    </G>
  );
}

/** Mũ cử nhân cho sinh viên, mũ lưỡi trai xanh cho tình nguyện viên. */
export function MascotCapShape({ cap }: { cap: MascotCap }) {
  if (cap === 'student') {
    return (
      <G transform="translate(0 8) rotate(-5 374 150)">
        <Path d="M270 150C270 118 478 118 478 150L484 214C450 190 298 190 264 214z" fill="#2a525e" stroke="#1f3a44" strokeWidth={18} strokeLinejoin="round" />
        <Path d="M374 66L566 128 374 190 182 128z" fill="#3b6c7a" stroke="#1f3a44" strokeWidth={20} strokeLinejoin="round" />
        <Path d="M374 66L566 128 374 128 182 128z" fill="#4d8696" />
        <Path d="M374 126C440 128 500 134 528 150L530 208" fill="none" stroke="#1f3a44" strokeWidth={17} strokeLinecap="round" />
        <Path d="M374 126C440 128 500 134 528 150L530 208" fill="none" stroke="#F6B83F" strokeWidth={9} strokeLinecap="round" />
        <Path d="M518 206h24l8 50c-14 8-28 8-40 0z" fill="#F6B83F" stroke="#1f3a44" strokeWidth={9} strokeLinejoin="round" />
      </G>
    );
  }
  return (
    <G transform="rotate(-4 374 150)">
      <Path d="M232 196C228 96 300 58 374 58S520 96 516 196z" fill="#2ca87f" stroke="#1b5e45" strokeWidth={20} strokeLinejoin="round" />
      <Path d="M300 190C292 116 330 62 374 60 418 62 456 116 448 190z" fill="#fff7eb" />
      <Path d="M374 58V80" stroke="#1b5e45" strokeWidth={10} />
      <G transform="translate(374 118)" fill="none" stroke="#267a4c" strokeWidth={8} strokeLinecap="round" strokeLinejoin="round">
        <Path d="M-22 6A23 23 0 0 1 8 -21M20 -12A23 23 0 0 1 14 18M4 23A23 23 0 0 1 -20 14" />
        <Path d="M2 -29L10 -21 0 -15M22 8L13 19 5 10M-26 22L-21 12-11 18" strokeWidth={7} />
      </G>
      <Path d="M206 206C250 156 498 156 542 206 548 228 526 234 508 226 440 200 308 200 240 226 222 234 200 228 206 206z" fill="#267a4c" stroke="#1b5e45" strokeWidth={18} strokeLinejoin="round" />
    </G>
  );
}

/** Tay trái, gốc toạ độ ở tâm bàn tay. `mirrored` cho tay phải. */
export function MascotArmShape({ mirrored = false }: { mirrored?: boolean }) {
  return (
    <G transform={mirrored ? 'scale(-1 1)' : 'scale(1 1)'}>
      <Path d={ARM} fill={c.skin} stroke={c.outline} strokeWidth={20} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={ARM_SHINE} fill="none" stroke="#ffffff" strokeWidth={9} strokeLinecap="round" />
    </G>
  );
}

const placed = ({ x, y, deg }: ArmPose) => `translate(${x} ${y}) rotate(${deg})`;

/** Linh vật đứng yên, cho ô trống, màn mở app và các thẻ. Chỉ để trang trí nên trình đọc màn hình bỏ qua. */
export function Mascot({
  size,
  arms = 'rest',
  eyes = 'open',
  mouth = 'smile',
  cap,
}: {
  size: number;
  arms?: ArmPoseName;
  eyes?: MascotEyes;
  mouth?: MascotMouth;
  cap?: MascotCap;
}) {
  const pose = armPoses[arms];
  const leafRoot = cap ? CAP_LEAF_ROOT[cap] : undefined;
  return (
    <Svg width={size} height={size} viewBox="24 2 700 700" accessible={false} importantForAccessibility="no-hide-descendants">
      <MascotFeet />
      {leafRoot ? null : <MascotLeaves />}
      <MascotTorso />
      <MascotFaceShape mouth={mouth} />
      <MascotEyesShape kind={eyes} />
      {cap && leafRoot ? (
        <>
          <G transform={`translate(${leafRoot.x} ${leafRoot.y}) scale(${CAP_LEAF_SCALE}) translate(-362 -172)`}>
            <MascotLeaves />
          </G>
          <MascotCapShape cap={cap} />
        </>
      ) : null}
      <G transform={placed(pose.left)}>
        <MascotArmShape />
      </G>
      <G transform={placed(pose.right)}>
        <MascotArmShape mirrored />
      </G>
    </Svg>
  );
}
