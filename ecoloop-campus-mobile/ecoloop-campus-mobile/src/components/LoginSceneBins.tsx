import React, { memo } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { binGroupColors, colors } from '../theme/colors';
import { badgeTrack, binSpots, flightTracks, lidTrack, tosses } from './loginSceneLayout';
import type { BinGroup, LoginSceneLayout, TossItem } from './loginSceneLayout';
import type { Intro } from './LoginSceneMotion';

const shades: Record<BinGroup, { dark: string; light: string }> = {
  organic: { dark: '#1f8563', light: '#53c79f' },
  recycle: { dark: '#2f62d4', light: '#7aa4ff' },
  hazard: { dark: '#b96d00', light: '#ffad33' },
  remain: { dark: '#4d5462', light: '#8d95a3' },
};

/** Biểu tượng in trên thùng, giống trang bản đồ và trang quản trị. */
const glyphs: Record<BinGroup, string> = {
  organic: 'M-9 9C-14 -6 0 -14 13 -12 14 2 6 13 -7 9M-12 14C-8 4 -2 -2 5 -5',
  recycle:
    'M-11 3A11.5 11.5 0 0 1 4 -10.8M10 -5.6A11.5 11.5 0 0 1 7 9M2 11.4A11.5 11.5 0 0 1 -9.6 7M0 -15l5 4-4 5M12.5 3.8L6.6 9.6 1.6 4.6M-13.6 11.5l4-5.4 6 3',
  hazard: 'M2 -14L-8 2H0L-2 14 8 -3H0Z',
  remain: 'M-8 -5C-13 3 -12 13 0 13S13 3 8 -5M-8 -5C-4 -3 4 -3 8 -5M-4 -5C-6 -9 -5 -12 -3 -13 -1 -11 1 -11 3 -13 5 -12 6 -9 4 -5',
};

/** Thùng vẽ trong khung 100 x 140, đáy ở y = 132. */
const BinBody = memo(function BinBody({ group, scale }: { group: BinGroup; scale: number }) {
  const main = binGroupColors[group];
  const { dark, light } = shades[group];
  return (
    <Svg width={100 * scale} height={140 * scale} viewBox="0 0 100 140">
      <Ellipse cx={50} cy={131} rx={44} ry={6} fill="#112233" opacity={0.16} />
      <Path d="M11 34H89L82 120C81.3 127 77 131 70 131H30C23 131 18.7 127 18 120Z" fill={main} />
      <Path d="M66 34H89L82 120C81.3 127 77 131 70 131H60C64 128 65 124 65.5 118Z" fill={dark} />
      <Path d="M22 46L27 116" stroke={light} strokeWidth={5} strokeLinecap="round" />
      <Circle cx={48} cy={82} r={23} fill="#ffffff" />
      <G transform="translate(48 82)">
        <Path d={glyphs[group]} fill="none" stroke={main} strokeWidth={3.8} strokeLinecap="round" strokeLinejoin="round" />
      </G>
    </Svg>
  );
});

/** Bản lề nắp ở (8, 32); khung hình nhận bản lề làm tâm để nắp bật quanh đó. */
const HINGE = { x: 8, y: 32 };
const LID = 192;

const BinLid = memo(function BinLid({ group, scale }: { group: BinGroup; scale: number }) {
  const { dark, light } = shades[group];
  return (
    <Svg width={LID * scale} height={LID * scale} viewBox={`${HINGE.x - LID / 2} ${HINGE.y - LID / 2} ${LID} ${LID}`}>
      <Path d="M38 14C38 6 62 6 62 14" fill="none" stroke={dark} strokeWidth={6} />
      <Rect x={3} y={14} width={94} height={20} rx={9} fill={light} />
      <Path d="M3 25H97C97 31 93 34 88 34H12C7 34 3 31 3 25z" fill={binGroupColors[group]} />
    </Svg>
  );
});

const ItemShape = memo(function ItemShape({ item, size }: { item: TossItem; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="-48 -48 96 96">
      {item === 'banana' ? (
        <>
          <Path d="M-3 -26C-1 -30 6 -30 7 -25 9 -14 26 2 30 16 31 21 26 23 22 20 14 14 8 8 6 0 6 12 4 22 -2 30 -5 34 -11 32 -11 27 -11 16 -10 8 -9 -1 -13 8 -20 14 -28 18 -33 20 -36 14 -32 11 -20 2 -6 -12 -3 -26z" fill="#ffd34d" stroke="#8a5a00" strokeWidth={3.5} strokeLinejoin="round" />
          <Path d="M-3 -26C-1 -30 6 -30 7 -25L6 -19H-4z" fill="#8a5a00" />
          <Path d="M-6 -10C-2 -6 2 -6 6 -10" fill="none" stroke="#fff2b8" strokeWidth={4} strokeLinecap="round" />
        </>
      ) : null}
      {item === 'bottle' ? (
        <>
          <Path d="M-7 -36H7V-28C7 -22 15 -18 15 -8V28C15 33 12 36 7 36H-7C-12 36 -15 33 -15 28V-8C-15 -18 -7 -22 -7 -28z" fill="#bfeaff" stroke="#2a6f96" strokeWidth={3.5} strokeLinejoin="round" />
          <Rect x={-9} y={-41} width={18} height={10} rx={3} fill="#4680ff" stroke="#2a4f9e" strokeWidth={3} />
          <Path d="M-15 -2H15V16H-15z" fill="#4680ff" />
          <Path d="M-9 -10V-5M-9 21V28" stroke="#ffffff" strokeWidth={4} strokeLinecap="round" />
        </>
      ) : null}
      {item === 'battery' ? (
        <>
          <Rect x={-14} y={-26} width={28} height={56} rx={6} fill="#ffad33" stroke="#7a4300" strokeWidth={3.5} />
          <Path d="M-14 6H14V24C14 28 12 30 8 30H-8C-12 30 -14 28 -14 24z" fill="#3a3f4a" />
          <Rect x={-6} y={-34} width={12} height={9} rx={3} fill="#cfd6df" stroke="#7a4300" strokeWidth={3} />
          <Path d="M0 -20V-6M-7 -13H7" stroke="#7a4300" strokeWidth={4} strokeLinecap="round" />
        </>
      ) : null}
      {item === 'cup' ? (
        <>
          <Path d="M-20 -20H20L14 30C13.5 33 12 34 9 34H-9C-12 34 -13.5 33 -14 30z" fill="#fff7eb" stroke="#5b4a40" strokeWidth={3.5} strokeLinejoin="round" />
          <Path d="M-18 -2H18L16 16H-16z" fill="#f47c65" />
          <Rect x={-24} y={-28} width={48} height={10} rx={4} fill="#8d95a3" stroke="#4d5462" strokeWidth={3} />
          <Path d="M4 -28L10 -46" stroke="#f47c65" strokeWidth={5} strokeLinecap="round" />
        </>
      ) : null}
    </Svg>
  );
});

const ITEM = 60;
const BADGE = 26;

/** Rác bay từ tay linh vật vào đúng thùng, nắp thùng tự mở và hiện dấu đúng. */
export const LoginSceneBins = memo(function LoginSceneBins({
  layout,
  intro,
  clock,
  weight,
}: {
  layout: LoginSceneLayout;
  intro: Intro;
  clock: Animated.Value;
  weight: Animated.Value;
}) {
  const { centerX, panelTop, unit } = layout;
  const size = ITEM * unit;
  const spot = (group: BinGroup) => {
    const { x, scale, lift } = binSpots[group];
    return { x: centerX + x * unit, bottom: panelTop - lift * unit, scale: scale * unit };
  };
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {tosses.map((toss, index) => {
        const target = spot(toss.bin);
        // Bàn tay giơ cao ở (126, 222) hoặc (622, 222) trong khung vẽ; vật nằm chếch ra ngoài bàn tay.
        const hand = { x: centerX + toss.side * 104 * unit, y: panelTop - 134 * unit };
        const flight = flightTracks(index, hand, { x: target.x, y: target.bottom - 46 * target.scale }, 104 * unit);
        const show = clock.interpolate(flight.show);
        return (
          <Animated.View
            key={toss.item}
            style={[
              styles.layer,
              { left: -size / 2, top: -size / 2, opacity: Animated.multiply(show, weight) },
              {
                transform: [
                  { translateX: clock.interpolate(flight.x) },
                  { translateY: clock.interpolate(flight.y) },
                  { rotate: clock.interpolate({ ...flight.turn, outputRange: [`${toss.side * 16}deg`, `${toss.side * 372}deg`] }) },
                  { scale: show },
                ],
              },
            ]}
          >
            <ItemShape item={toss.item} size={size} />
          </Animated.View>
        );
      })}

      {(Object.keys(binSpots) as BinGroup[]).map((group, index) => {
        const { x, bottom, scale } = spot(group);
        const order = tosses.findIndex(toss => toss.bin === group);
        const open = Animated.multiply(clock.interpolate(lidTrack(order)), weight);
        // Khung cao gấp đôi thùng để tâm khung là đáy thùng: thùng nảy lên từ mặt cỏ.
        const half = 140 * scale;
        return (
          <Animated.View
            key={group}
            style={[
              styles.layer,
              { left: x - 50 * scale, top: bottom - half, width: 100 * scale, height: half * 2 },
              { transform: [{ scale: intro.bins[index] }] },
            ]}
          >
            <View style={{ top: 8 * scale }}>
              <BinBody group={group} scale={scale} />
              <Animated.View
                style={[
                  styles.layer,
                  { left: (HINGE.x - LID / 2) * scale, top: (HINGE.y - LID / 2) * scale },
                  { transform: [{ rotate: open.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '-40deg'] }) }] },
                ]}
              >
                <BinLid group={group} scale={scale} />
              </Animated.View>
            </View>
          </Animated.View>
        );
      })}

      {tosses.map((toss, index) => {
        const target = spot(toss.bin);
        const pop = clock.interpolate(badgeTrack(index));
        const badge = BADGE * unit;
        return (
          <Animated.View
            key={toss.bin}
            style={[
              styles.badge,
              { left: target.x - badge / 2, top: target.bottom - 132 * target.scale - badge, width: badge, height: badge, borderRadius: badge / 2 },
              { opacity: weight, transform: [{ scale: pop }] },
            ]}
          >
            <Ionicons name="checkmark-sharp" size={badge * 0.72} color={colors.leafStrong} />
          </Animated.View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  layer: { position: 'absolute' },
  badge: { position: 'absolute', alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
});
