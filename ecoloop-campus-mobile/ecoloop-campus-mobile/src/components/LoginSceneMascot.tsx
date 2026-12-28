import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg from 'react-native-svg';
import { MascotArmShape, MascotCapShape, MascotEyesShape, MascotFaceShape, MascotLeaves, MascotTorso } from './Mascot';
import { armRaiseTrack, gazeTrack, waveTrack } from './loginSceneLayout';
import { dropCap, jump, shake, useArm, useCycle, useFollow, useValue, wave } from './LoginSceneMotion';
import type { Intro } from './LoginSceneMotion';
import { armPoses, CAP_LEAF_ROOT, CAP_LEAF_SCALE, EYES_CENTER, SHOULDER } from './mascotArt';
import type { ArmPoseName, MascotCap, MascotEyes, MascotMouth } from './mascotArt';

/** greet: vừa mở màn hình; look: đang gõ email; hide/peek: đang gõ mật khẩu ẩn/hiện. */
export type MascotMood = 'greet' | 'idle' | 'look' | 'hide' | 'peek' | 'sad' | 'happy';

const moods: Record<MascotMood, { arms: ArmPoseName; eyes: MascotEyes; mouth: MascotMouth }> = {
  greet: { arms: 'lean', eyes: 'open', mouth: 'open' },
  idle: { arms: 'lean', eyes: 'open', mouth: 'smile' },
  look: { arms: 'lean', eyes: 'open', mouth: 'smile' },
  hide: { arms: 'cover', eyes: 'open', mouth: 'wavy' },
  peek: { arms: 'peek', eyes: 'open', mouth: 'oh' },
  sad: { arms: 'sad', eyes: 'sad', mouth: 'sad' },
  happy: { arms: 'cheer', eyes: 'happy', mouth: 'open' },
};

/** Linh vật cao 0,33 dp cho mỗi đơn vị vẽ, trên điện thoại rộng 411 dp. */
const ART_SCALE = 0.33;
/** Điểm chạm đất trong khung vẽ. Khung của linh vật nhận điểm này làm tâm, nên phóng to và nhún đều tính từ chân. */
const FOOT = { x: 374, y: 566 };
const HALF_WIDTH = 400;
const HALF_HEIGHT = 620;

type Transform = NonNullable<Animated.WithAnimatedObject<ViewStyle>['transform']>;

const degrees = (value: Animated.AnimatedInterpolation<number> | Animated.Value | Animated.AnimatedMultiplication<number> | Animated.AnimatedAddition<number>) =>
  value.interpolate({ inputRange: [-720, 720], outputRange: ['-720deg', '720deg'] });

/** Một mảnh hình có tâm (x, y) trong khung vẽ. Tâm này cũng là trục xoay và co giãn của mảnh. */
function Part({
  x,
  y,
  width,
  height,
  scale,
  transform,
  opacity,
  children,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  scale: number;
  transform?: unknown;
  opacity?: unknown;
  children: React.ReactNode;
}) {
  return (
    <Animated.View
      style={[
        styles.part,
        {
          left: (x - FOOT.x + HALF_WIDTH - width / 2) * scale,
          top: (y - FOOT.y + HALF_HEIGHT - height / 2) * scale,
          width: width * scale,
          height: height * scale,
        },
        { transform: transform as Transform, opacity: opacity as number },
      ]}
    >
      <Svg width={width * scale} height={height * scale} viewBox={`${x - width / 2} ${y - height / 2} ${width} ${height}`}>
        {children}
      </Svg>
    </Animated.View>
  );
}

export type MascotRig = ReturnType<typeof useMascotRig>;

/** Mọi chuyển động của linh vật. Thân và hai tay nằm ở hai lớp trước/sau khung đăng nhập nên phải dùng chung một bộ. */
export function useMascotRig({
  mood,
  cap,
  unit,
  compact,
  compactScale,
  typed,
  active,
  reduce,
  intro,
  clock,
  weight,
}: {
  mood: MascotMood;
  cap: MascotCap;
  unit: number;
  /** 0 là cảnh đủ, 1 là cảnh thu gọn khi bàn phím mở. */
  compact: Animated.Value;
  compactScale: number;
  /** Phần email đã gõ, từ 0 đến 1; mắt nhìn theo con trỏ. */
  typed: number;
  active: boolean;
  reduce: boolean;
  intro: Intro;
  clock: Animated.Value;
  weight: Animated.Value;
}) {
  const look = moods[mood];
  const breath = useCycle(active && !reduce, 3600);
  const blink = useCycle(active && !reduce, 6400);
  const left = useArm(armPoses[look.arms].left, reduce);
  const right = useArm(armPoses[mood === 'greet' ? 'cheer' : look.arms].right, reduce);
  const lookX = useFollow(mood === 'look' ? -11 + typed * 22 : mood === 'peek' ? -5 : 0, reduce, 160);
  const lookY = useFollow(mood === 'look' ? 11 : mood === 'peek' ? 9 : mood === 'sad' ? 6 : 0, reduce, 160);
  const shift = useValue(0);
  const hop = useValue(0);
  const capDrop = useValue(0);
  const waving = useValue(0);

  useEffect(() => {
    if (reduce) return undefined;
    const reaction =
      mood === 'sad' ? shake(shift) : mood === 'happy' ? jump(hop, 3) : mood === 'greet' ? wave(waving) : undefined;
    reaction?.start();
    return () => {
      reaction?.stop();
      shift.setValue(0);
      hop.setValue(0);
      waving.setValue(0);
    };
  }, [hop, mood, reduce, shift, waving]);

  const lastCap = useRef(cap);
  useEffect(() => {
    if (lastCap.current === cap) return undefined;
    lastCap.current = cap;
    if (reduce) return undefined;
    const swap = Animated.parallel([dropCap(capDrop), jump(hop)]);
    swap.start();
    return () => swap.stop();
  }, [cap, capDrop, hop, reduce]);

  return useMemo(() => {
    const scale = ART_SCALE * unit;
    const gaze = Animated.multiply(clock.interpolate(gazeTrack()), weight);
    const breathe = breath.interpolate(waveTrack(1));
    const shrink = compact.interpolate({ inputRange: [0, 1], outputRange: [1, compactScale] });
    const base = [
      { translateX: Animated.multiply(shift, unit) },
      { translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [0, -34 * unit] }) },
      { scale: shrink },
      { scaleY: breathe.interpolate({ inputRange: [-1, 1], outputRange: [0.988, 1.012] }) },
      { scaleX: breathe.interpolate({ inputRange: [-1, 1], outputRange: [1.006, 0.994] }) },
    ];
    const arm = (side: 'left' | 'right', pose: ReturnType<typeof useArm>) => {
      const sign = side === 'left' ? -1 : 1;
      const raise = Animated.multiply(clock.interpolate(armRaiseTrack(sign)), weight);
      // Từ mép khung lên tư thế giơ cao, vòng ra phía ngoài thân.
      return [
        { translateX: Animated.multiply(Animated.add(pose.x, Animated.multiply(raise, 82 * sign)), scale) },
        { translateY: Animated.multiply(Animated.add(pose.y, Animated.multiply(raise, -350)), scale) },
        { rotate: degrees(Animated.add(pose.deg, Animated.multiply(raise, -138 * sign))) },
        { scale: intro.hands },
      ];
    };
    return {
      scale,
      cap,
      eyes: look.eyes,
      mouth: look.mouth,
      bodyTransform: [
        { translateY: intro.body.interpolate({ inputRange: [0, 1], outputRange: [215 * unit, 0] }) },
        ...base,
      ],
      armsTransform: base,
      // Mặt lệch nhẹ theo hướng nhìn cho có khối.
      face: [
        { translateX: Animated.multiply(Animated.add(Animated.multiply(gaze, 7), Animated.multiply(lookX, 0.6)), scale) },
        { translateY: Animated.multiply(lookY, 0.5 * scale) },
      ],
      eyesTransform: [
        { translateX: Animated.multiply(Animated.add(Animated.multiply(gaze, 17), Animated.multiply(lookX, 1.6)), scale) },
        { translateY: Animated.multiply(Animated.add(Animated.multiply(Animated.multiply(gaze, gaze), -7), Animated.multiply(lookY, 1.4)), scale) },
        {
          scaleY: blink.interpolate({
            inputRange: [0, 0.4, 0.412, 0.432, 0.86, 0.872, 0.888, 0.9, 0.914, 0.93, 1],
            outputRange: [1, 1, 0.08, 1, 1, 0.08, 1, 1, 0.08, 1, 1],
          }),
        },
      ],
      leaves: [
        { rotate: degrees(breath.interpolate(waveTrack(3.5, 0.18))) },
        { scale: CAP_LEAF_SCALE },
      ],
      capTransform: [
        { translateY: capDrop.interpolate({ inputRange: [0, 1], outputRange: [0, -78 * unit] }) },
        { rotate: degrees(Animated.multiply(capDrop, 7)) },
      ],
      left: arm('left', left),
      right: arm('right', right),
      wave: [{ rotate: degrees(Animated.multiply(waving, 17)) }],
    };
  }, [blink, breath, cap, capDrop, clock, compact, compactScale, hop, intro, left, look.eyes, look.mouth, lookX, lookY, right, shift, unit, waving, weight]);
}

function Frame({ x, y, scale, transform, children }: { x: number; y: number; scale: number; transform: unknown; children: React.ReactNode }) {
  const box: StyleProp<ViewStyle> = {
    left: x - HALF_WIDTH * scale,
    top: y - HALF_HEIGHT * scale,
    width: HALF_WIDTH * 2 * scale,
    height: HALF_HEIGHT * 2 * scale,
  };
  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[styles.part, box, { transform: transform as Transform }]}
    >
      {children}
    </Animated.View>
  );
}

/** Thân, mặt, lá và mũ: nằm sau khung đăng nhập nên trông như nhô lên từ sau mép khung. */
export function MascotBody({ rig, x, y }: { rig: MascotRig; x: number; y: number }) {
  const { scale } = rig;
  const root = CAP_LEAF_ROOT[rig.cap];
  return (
    <Frame x={x} y={y} scale={scale} transform={rig.bodyTransform}>
      <Part x={374} y={385} width={628} height={500} scale={scale}>
        <MascotTorso />
      </Part>
      <Part x={374} y={335} width={420} height={150} scale={scale} transform={rig.face}>
        <MascotFaceShape mouth={rig.mouth} />
      </Part>
      <Part x={EYES_CENTER.x} y={EYES_CENTER.y} width={300} height={170} scale={scale} transform={rig.eyesTransform}>
        <MascotEyesShape kind={rig.eyes} />
      </Part>
      <Animated.View style={[styles.fill, { transform: rig.capTransform as unknown as Transform }]}>
        <Leaves x={root.x} y={root.y} scale={scale} transform={rig.leaves} />
        <Part x={374} y={150} width={430} height={290} scale={scale}>
          <MascotCapShape cap={rig.cap} />
        </Part>
      </Animated.View>
    </Frame>
  );
}

/** Hai lá đung đưa quanh gốc lá. */
function Leaves({ x, y, scale, transform }: { x: number; y: number; scale: number; transform: unknown }) {
  const size = 320 * scale;
  return (
    <Animated.View
      style={[
        styles.part,
        {
          left: (x - FOOT.x + HALF_WIDTH) * scale - size / 2,
          top: (y - FOOT.y + HALF_HEIGHT) * scale - size / 2,
          width: size,
          height: size,
          transform: transform as Transform,
        },
      ]}
    >
      <Svg width={size} height={size} viewBox="202 12 320 320">
        <MascotLeaves />
      </Svg>
    </Animated.View>
  );
}

/** Khung của bàn tay, tính bằng đơn vị vẽ. */
const HAND = 190;
/** Khung quanh khớp vai: đủ rộng để chứa cả bàn tay khi vẫy. */
const SWING = 330;

/** Hai tay: nằm trước khung đăng nhập nên vắt được qua mép khung. */
export function MascotArms({ rig, x, y }: { rig: MascotRig; x: number; y: number }) {
  const { scale } = rig;
  const hand = (side: 'left' | 'right') => {
    const mirrored = side === 'right';
    const shoulder = { x: mirrored ? -SHOULDER.x : SHOULDER.x, y: SHOULDER.y };
    return (
      <Animated.View
        style={[
          styles.part,
          {
            left: (HALF_WIDTH - FOOT.x - HAND / 2) * scale,
            top: (HALF_HEIGHT - FOOT.y - HAND / 2) * scale,
            width: HAND * scale,
            height: HAND * scale,
            transform: rig[side] as unknown as Transform,
          },
        ]}
      >
        <Animated.View
          style={[
            styles.part,
            {
              left: (HAND / 2 + shoulder.x - SWING / 2) * scale,
              top: (HAND / 2 + shoulder.y - SWING / 2) * scale,
              width: SWING * scale,
              height: SWING * scale,
            },
            mirrored && { transform: rig.wave as unknown as Transform },
          ]}
        >
          <Svg width={SWING * scale} height={SWING * scale} viewBox={`${shoulder.x - SWING / 2} ${shoulder.y - SWING / 2} ${SWING} ${SWING}`}>
            <MascotArmShape mirrored={mirrored} />
          </Svg>
        </Animated.View>
      </Animated.View>
    );
  };
  return (
    <Frame x={x} y={y} scale={scale} transform={rig.armsTransform}>
      {hand('left')}
      {hand('right')}
    </Frame>
  );
}

const styles = StyleSheet.create({
  part: { position: 'absolute' },
  fill: { ...StyleSheet.absoluteFillObject },
});
