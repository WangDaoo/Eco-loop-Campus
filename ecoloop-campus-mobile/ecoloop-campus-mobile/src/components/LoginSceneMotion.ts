/**
 * Hoạt ảnh của màn đăng nhập. Mọi giá trị chạy ở luồng giao diện (native driver),
 * nên gõ phím hay gọi máy chủ không làm khựng hình.
 */
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing } from 'react-native';
import { LOOP_SECONDS, nearestAngle, STILL_CLOCK } from './loginSceneLayout';
import type { ArmPose } from './mascotArt';

/** Lắng nghe cài đặt giảm chuyển động của hệ thống. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => subscription.remove();
  }, []);
  return reduce;
}

export function useValue(initial: number) {
  return useRef(new Animated.Value(initial)).current;
}

const timing = (value: Animated.Value, toValue: number, duration: number, easing = Easing.inOut(Easing.quad)) =>
  Animated.timing(value, { toValue, duration, easing, useNativeDriver: true });
const spring = (value: Animated.Value, toValue: number, tension = 90, friction = 9) =>
  Animated.spring(value, { toValue, tension, friction, useNativeDriver: true });

/** Đồng hồ chạy đều từ 0 đến 1 rồi lặp lại; dừng hẳn khi màn hình bị che. */
export function useCycle(running: boolean, milliseconds: number) {
  const value = useValue(0);
  useEffect(() => {
    if (!running) return undefined;
    value.setValue(0);
    const loop = Animated.loop(timing(value, 1, milliseconds, Easing.linear));
    loop.start();
    return () => loop.stop();
  }, [milliseconds, running, value]);
  return value;
}

/**
 * Đồng hồ ném rác. `weight` là 1 khi linh vật đang ném, về 0 thì tay và vật đang bay êm ái biến mất.
 */
export function useTossClock(tossing: boolean, reduce: boolean) {
  const clock = useValue(0);
  const weight = useValue(0);
  useEffect(() => {
    if (!tossing) {
      const fade = timing(weight, 0, 180);
      fade.start();
      return () => fade.stop();
    }
    weight.setValue(1);
    if (reduce) {
      clock.setValue(STILL_CLOCK);
      return undefined;
    }
    clock.setValue(0);
    const loop = Animated.loop(timing(clock, 1, LOOP_SECONDS * 1000, Easing.linear));
    loop.start();
    // Để đồng hồ chạy nốt trong lúc `weight` tắt dần, tránh tay giật về chỗ cũ.
    return () => {
      setTimeout(() => loop.stop(), 200);
    };
  }, [clock, reduce, tossing, weight]);
  return { clock, weight };
}

export type Intro = {
  ground: Animated.Value;
  sun: Animated.Value;
  bins: Animated.Value[];
  hands: Animated.Value;
  body: Animated.Value;
  words: Animated.Value;
  panel: Animated.Value;
};

/** Màn mở đầu: đồi và khung trồi lên, mặt trời mọc, thùng nảy ra, hai tay bám mép khung rồi linh vật nhô lên. */
export function useIntro(reduce: boolean): Intro {
  const intro = useRef<Intro>({
    ground: new Animated.Value(0),
    sun: new Animated.Value(0),
    bins: [0, 1, 2, 3].map(() => new Animated.Value(0)),
    hands: new Animated.Value(0),
    body: new Animated.Value(0),
    words: new Animated.Value(0),
    panel: new Animated.Value(0),
  }).current;
  useEffect(() => {
    const { bins, ...layers } = intro;
    if (reduce) {
      [...Object.values(layers), ...bins].forEach(value => value.setValue(1));
      return undefined;
    }
    const after = (delay: number, animation: Animated.CompositeAnimation) => Animated.sequence([Animated.delay(delay), animation]);
    const show = Animated.parallel([
      after(60, timing(layers.panel, 1, 460, Easing.out(Easing.cubic))),
      after(60, timing(layers.ground, 1, 520, Easing.out(Easing.cubic))),
      after(180, spring(layers.sun, 1, 34, 8)),
      after(260, timing(layers.words, 1, 620, Easing.out(Easing.cubic))),
      ...bins.map((value, index) => after(420 + index * 90, spring(value, 1, 130, 7))),
      after(640, spring(layers.hands, 1, 150, 8)),
      after(900, spring(layers.body, 1, 62, 7)),
    ]);
    show.start();
    return () => show.stop();
  }, [intro, reduce]);
  return intro;
}

/** Tay di chuyển và xoay tới tư thế mới theo đường ngắn nhất. */
export function useArm(pose: ArmPose, reduce: boolean) {
  const x = useValue(pose.x);
  const y = useValue(pose.y);
  const deg = useValue(pose.deg);
  const angle = useRef(pose.deg);
  useEffect(() => {
    angle.current = nearestAngle(angle.current, pose.deg);
    if (reduce) {
      x.setValue(pose.x);
      y.setValue(pose.y);
      deg.setValue(angle.current);
      return undefined;
    }
    const move = Animated.parallel([spring(x, pose.x, 110, 11), spring(y, pose.y, 110, 11), spring(deg, angle.current, 110, 11)]);
    move.start();
    return () => move.stop();
  }, [deg, pose.deg, pose.x, pose.y, reduce, x, y]);
  return { x, y, deg };
}

/** Giá trị trượt theo trạng thái, ví dụ hướng nhìn hoặc cảnh thu gọn. */
export function useFollow(target: number, reduce: boolean, milliseconds = 240) {
  const value = useValue(target);
  useEffect(() => {
    if (reduce) {
      value.setValue(target);
      return undefined;
    }
    const move = timing(value, target, milliseconds, Easing.out(Easing.cubic));
    move.start();
    return () => move.stop();
  }, [milliseconds, reduce, target, value]);
  return value;
}

/** Lắc đầu khi đăng nhập sai. */
export const shake = (value: Animated.Value) =>
  Animated.sequence([-9, 9, -7, 7, -4, 0].map(offset => timing(value, offset, 66)));

/** Nhảy cẫng lên `count` lần; 1 là cao nhất. */
export const jump = (value: Animated.Value, count = 1) =>
  Animated.sequence(
    Array.from({ length: count }, (_, index) => 1 - index * 0.3).flatMap(height => [
      timing(value, height, 170, Easing.out(Easing.quad)),
      timing(value, 0, 190, Easing.in(Easing.quad)),
    ])
  );

/** Mũ mới rơi xuống đầu khi đổi vai trò. */
export const dropCap = (value: Animated.Value) => {
  value.setValue(1);
  return spring(value, 0, 120, 6);
};

/** Pháo giấy bung ra từ sau lưng linh vật. */
export const burst = (value: Animated.Value) => {
  value.setValue(0);
  return timing(value, 1, 1100, Easing.out(Easing.quad));
};

/** Vẫy tay chào ba cái, quanh khớp vai. */
export const wave = (value: Animated.Value) =>
  Animated.sequence([1, -1, 1, -1, 1, 0].map(side => timing(value, side, 170)));
