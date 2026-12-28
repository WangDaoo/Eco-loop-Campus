import React, { memo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Circle, Defs, G, LinearGradient as SvgGradient, Path, Rect, Stop } from 'react-native-svg';
import { colors } from '../theme/colors';
import { waveTrack } from './loginSceneLayout';
import type { LoginSceneLayout } from './loginSceneLayout';
import { useCycle } from './LoginSceneMotion';
import type { Intro } from './LoginSceneMotion';

/** Phần cảnh nằm sau mép khung đăng nhập, lộ ra ở hai góc bo tròn. */
export const BEHIND_PANEL = 40;

const point = (radius: number, degrees: number) => {
  const angle = (degrees * Math.PI) / 180;
  return `${(radius * Math.cos(angle)).toFixed(2)} ${(radius * Math.sin(angle)).toFixed(2)}`;
};

const RAY_COUNT = 14;
const raysPath = Array.from({ length: RAY_COUNT }, (_, index) => {
  const from = (index * 360) / RAY_COUNT;
  return `M0 0L${point(100, from)}L${point(100, from + 180 / RAY_COUNT)}z`;
}).join('');

/** Ba mũi tên nối thành vòng tái chế quanh mặt trời, bán kính tính theo mặt trời 104 dp. */
const RING_RADIUS = 121;
const RING_WIDTH = 9;
const ringArcs = [8, 128, 248].map(
  from => `M${point(RING_RADIUS, from)}A${RING_RADIUS} ${RING_RADIUS} 0 0 1 ${point(RING_RADIUS, from + 84)}`
);
const ringHeads = [92, 212, 332].map(at => {
  const half = RING_WIDTH * 1.35;
  const tip = at + (((half * 1.5) / RING_RADIUS) * 180) / Math.PI;
  return `M${point(RING_RADIUS + half, at)}L${point(RING_RADIUS, tip)}L${point(RING_RADIUS - half, at)}z`;
});

const CLOUD = 'M12 44C-6 44 -6 20 12 20 14 4 38 -4 50 10 62 0 84 6 84 22 100 22 100 44 84 44z';

const spin = (value: Animated.Value, from: number, turn: number) => ({
  rotate: value.interpolate({ inputRange: [0, 1], outputRange: [`${from}deg`, `${from + turn}deg`] }),
});

/** Bầu trời, nắng, mây, mặt trời, trường học và đồi cỏ. Không phụ thuộc vào biểu mẫu nên chỉ vẽ một lần. */
export const LoginSceneBackdrop = memo(function LoginSceneBackdrop({
  layout,
  intro,
  moving,
}: {
  layout: LoginSceneLayout;
  intro: Intro;
  moving: boolean;
}) {
  const { width, centerX, panelTop, unit } = layout;
  const height = panelTop + BEHIND_PANEL;
  const sunY = panelTop - 120 * unit;
  const sun = 104 * unit;
  const ringBox = (RING_RADIUS + 20) * 2 * unit;
  // Vẽ tia nắng ở kích thước một phần ba rồi phóng lên: mép tia vốn mềm, mà đỡ tốn bộ nhớ ảnh.
  const reach = Math.hypot(centerX, Math.max(sunY, height - sunY)) + 12;
  const raysBox = (reach * 2) / 3;

  const rays = useCycle(moving, 90000);
  const ring = useCycle(moving, 26000);
  const drift = useCycle(moving, 24000);

  const rise = (distance: number) => ({ translateY: intro.ground.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] }) });
  const cloud = (x: number, y: number, scale: number, from: number, phase: number) => (
    <Animated.View
      style={[
        styles.layer,
        {
          left: x,
          top: y,
          transform: [
            { translateX: Animated.add(intro.words.interpolate({ inputRange: [0, 1], outputRange: [from, 0] }), drift.interpolate(waveTrack(9, phase))) },
          ],
        },
      ]}
    >
      <Svg width={96 * scale * unit} height={48 * scale * unit} viewBox="-2 0 98 46">
        <Path d={CLOUD} fill="#ffffff" />
      </Svg>
    </Animated.View>
  );

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <LinearGradient colors={[colors.sky, '#c9f1fb', colors.canvas]} locations={[0, 0.5, 0.82]} style={StyleSheet.absoluteFill} />

      <Animated.View
        style={[
          styles.layer,
          {
            left: centerX - raysBox / 2,
            top: sunY - raysBox / 2,
            opacity: intro.sun.interpolate({ inputRange: [0, 1], outputRange: [0, 0.28], extrapolate: 'clamp' }),
            transform: [{ scale: 3 }, spin(rays, 6, 360)],
          },
        ]}
      >
        <Svg width={raysBox} height={raysBox} viewBox="-100 -100 200 200">
          <Path d={raysPath} fill="#ffffff" />
        </Svg>
      </Animated.View>

      {cloud(width * 0.64, layout.showTagline ? panelTop - 356 * unit : panelTop - 200 * unit, 0.72, 90, 0)}
      {cloud(-24 * unit, panelTop - 246 * unit, 0.8, -90, 0.35)}
      {cloud(width - 80 * unit, panelTop - 226 * unit, 0.86, 90, 0.7)}

      <Animated.View
        style={[
          styles.layer,
          { left: centerX - sun, top: sunY - sun },
          { transform: [{ translateY: intro.sun.interpolate({ inputRange: [0, 1], outputRange: [170 * unit, 0] }) }] },
        ]}
      >
        <LinearGradient colors={['#fa9a86', '#ffc7a8']} style={{ width: sun * 2, height: sun * 2, borderRadius: sun }} />
      </Animated.View>
      <Animated.View
        style={[
          styles.layer,
          { left: centerX - ringBox / 2, top: sunY - ringBox / 2 },
          {
            opacity: intro.sun.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0, 0, 1], extrapolate: 'clamp' }),
            transform: [
              spin(ring, -30, 360),
              { rotate: intro.sun.interpolate({ inputRange: [0, 1], outputRange: ['-140deg', '0deg'] }) },
              { scale: intro.sun.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) },
            ],
          },
        ]}
      >
        <Svg width={ringBox} height={ringBox} viewBox={`${-RING_RADIUS - 20} ${-RING_RADIUS - 20} ${RING_RADIUS * 2 + 40} ${RING_RADIUS * 2 + 40}`}>
          {ringArcs.map(path => (
            <Path key={path} d={path} fill="none" stroke="#ffffff" strokeWidth={RING_WIDTH} strokeLinecap="round" />
          ))}
          {ringHeads.map(path => (
            <Path key={path} d={path} fill="#ffffff" stroke="#ffffff" strokeWidth={RING_WIDTH * 0.3} strokeLinejoin="round" />
          ))}
        </Svg>
      </Animated.View>

      <Animated.View style={[styles.layer, { left: centerX - 206 * unit, top: panelTop - 146 * unit, transform: [rise(60 * unit)] }]}>
        <Campus unit={unit} />
      </Animated.View>
      <Animated.View style={[styles.layer, { left: 0, top: panelTop - 96 * unit, transform: [rise(100 * unit)] }]}>
        <Hills width={width} height={96 * unit + BEHIND_PANEL} />
      </Animated.View>
    </View>
  );
});

/** Hai dãy nhà của trường, màu hồng nhạt chìm vào trời. */
function Campus({ unit }: { unit: number }) {
  const windows = [8, 24, 40, 60, 76].flatMap(x => [
    [x, 48],
    [x, 68],
  ]);
  const farWindows = [330, 346, 384, 400].map(x => [x, 60]);
  return (
    <Svg width={412 * unit} height={110 * unit} viewBox="0 10 412 110">
      <G fill="#f3a594" opacity={0.6}>
        <Path d="M-4 120V38H42V16H58V38H96V120z" />
        <Path d="M322 120V48H352V26L372 10L392 26V48H415V120z" />
      </G>
      <G fill="#ffffff" opacity={0.72}>
        {[...windows, ...farWindows].map(([x, y]) => (
          <Rect key={`${x}-${y}`} x={x} y={y} width={9} height={11} rx={2} />
        ))}
        <Circle cx={372} cy={34} r={7} />
      </G>
    </Svg>
  );
}

function Hills({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} viewBox="0 0 411 136" preserveAspectRatio="none">
      <Defs>
        <SvgGradient id="hillFar" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#a5e6b6" />
          <Stop offset="1" stopColor="#6fcf97" />
        </SvgGradient>
        <SvgGradient id="hillNear" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#63c98d" />
          <Stop offset="1" stopColor="#2f9a68" />
        </SvgGradient>
      </Defs>
      <Path d="M0 38C70 4 130 30 205 24S350 2 411 36V136H0z" fill="url(#hillFar)" />
      <Path d="M0 74C80 46 140 66 205 62S340 46 411 72V136H0z" fill="url(#hillNear)" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
});
