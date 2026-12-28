import React, { useEffect, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { fontFamilies } from '../theme/typography';
import { Text } from './AppText';
import { loginSceneLayout } from './loginSceneLayout';
import { BEHIND_PANEL, LoginSceneBackdrop } from './LoginSceneBackdrop';
import { LoginSceneBins } from './LoginSceneBins';
import { MascotArms, MascotBody, useMascotRig } from './LoginSceneMascot';
import type { MascotMood } from './LoginSceneMascot';
import { burst, useFollow, useIntro, useReduceMotion, useTossClock, useValue } from './LoginSceneMotion';
import type { MascotCap } from './mascotArt';

/** Từ lúc mở màn hình tới khi linh vật vẫy tay chào xong. */
const GREET_FROM_MS = 1150;
const GREET_FOR_MS = 1500;
const POKED_FOR_MS = 1200;

const confettiColors = [colors.accent, colors.gold, colors.sky, '#2ca87f', '#4680ff', '#ffffff'];
/** Mỗi mảnh giấy: hướng bay (độ, 0 là thẳng lên), tầm xa, góc xoay. */
const confetti = Array.from({ length: 18 }, (_, index) => ({
  angle: -86 + index * 10.1,
  reach: 128 + ((index * 53) % 74),
  spin: 200 + ((index * 97) % 340),
  color: confettiColors[index % confettiColors.length],
}));

/**
 * Màn đăng nhập: cảnh sân trường phía trên, khung biểu mẫu phía dưới, linh vật nhô lên từ sau mép khung.
 * Biểu mẫu là `children`; cảnh chỉ để trang trí nên trình đọc màn hình bỏ qua.
 */
export function LoginScene({
  mood,
  cap,
  typed,
  compact,
  brandName,
  children,
}: {
  mood: Exclude<MascotMood, 'greet'>;
  cap: MascotCap;
  typed: number;
  /** Bàn phím đang mở: thu cảnh lại để nhường chỗ cho biểu mẫu. */
  compact: boolean;
  brandName: string;
  children: React.ReactNode;
}) {
  const { width, height, fontScale } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  const active = useIsFocused();
  const reduce = useReduceMotion();
  const layout = useMemo(
    () => loginSceneLayout({ width, height, insetTop: top, insetBottom: bottom, fontScale }),
    [bottom, fontScale, height, top, width],
  );
  const { panelTop, compactTop, unit, centerX } = layout;

  const [greeting, setGreeting] = useState<'before' | 'now' | 'done'>('before');
  const [poked, setPoked] = useState(0);
  useEffect(() => {
    const start = setTimeout(() => setGreeting('now'), GREET_FROM_MS);
    const end = setTimeout(() => setGreeting('done'), GREET_FROM_MS + GREET_FOR_MS);
    return () => {
      clearTimeout(start);
      clearTimeout(end);
    };
  }, []);
  useEffect(() => {
    if (!poked) return undefined;
    const timer = setTimeout(() => setPoked(0), POKED_FOR_MS);
    return () => clearTimeout(timer);
  }, [poked]);

  const shown: MascotMood = mood !== 'idle' ? mood : poked ? 'happy' : greeting === 'now' && !reduce ? 'greet' : 'idle';
  const intro = useIntro(reduce);
  const { clock, weight } = useTossClock(active && shown === 'idle' && (reduce || greeting === 'done') && !compact, reduce);
  const folded = useFollow(compact ? 1 : 0, reduce, 260);
  const rig = useMascotRig({
    mood: shown,
    cap,
    unit,
    compact: folded,
    compactScale: layout.compactScale,
    typed,
    active,
    reduce,
    intro,
    clock,
    weight,
  });

  const party = useValue(1);
  useEffect(() => {
    if (mood !== 'happy' || reduce) return undefined;
    const pop = burst(party);
    pop.start();
    return () => pop.stop();
  }, [mood, party, reduce]);

  // Khung nhận vị trí mới ngay để ô đang gõ không bị che, rồi trượt từ chỗ cũ tới đó.
  const panelAt = compact ? compactTop : panelTop;
  const sceneShift = folded.interpolate({ inputRange: [0, 1], outputRange: [0, compactTop - panelTop] });
  const panelShift = Animated.add(
    folded.interpolate({ inputRange: [0, 1], outputRange: [panelTop - panelAt, compactTop - panelAt] }),
    intro.panel.interpolate({ inputRange: [0, 1], outputRange: [90, 0] })
  );
  const wordsOpacity = Animated.multiply(intro.words, folded.interpolate({ inputRange: [0, 0.6], outputRange: [1, 0], extrapolate: 'clamp' }));

  return (
    <View style={styles.root}>
      <Animated.View
        style={[styles.scene, { height: panelTop + BEHIND_PANEL, transform: [{ translateY: sceneShift }] }]}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <LoginSceneBackdrop layout={layout} intro={intro} moving={active && !reduce} />
        <LoginSceneBins layout={layout} intro={intro} clock={clock} weight={weight} />
        {confetti.map((piece, index) => {
          const angle = (piece.angle * Math.PI) / 180;
          const far = piece.reach * unit;
          return (
            <Animated.View
              key={index}
              pointerEvents="none"
              style={[
                styles.confetti,
                { left: centerX - 5, top: panelTop - 96 * unit, backgroundColor: piece.color },
                {
                  opacity: party.interpolate({ inputRange: [0, 0.05, 0.75, 1], outputRange: [0, 1, 1, 0] }),
                  transform: [
                    { translateX: party.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(angle) * far] }) },
                    {
                      translateY: party.interpolate({
                        inputRange: [0, 0.35, 0.65, 1],
                        outputRange: [0, -Math.cos(angle) * far * 0.8 - 30 * unit, -Math.cos(angle) * far - 24 * unit, -Math.cos(angle) * far + 46 * unit],
                      }),
                    },
                    { rotate: party.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${piece.spin}deg`] }) },
                  ],
                },
              ]}
            />
          );
        })}
        <MascotBody rig={rig} x={centerX} y={panelTop - 4} />
        <Pressable
          accessible={false}
          onPress={() => setPoked(count => count + 1)}
          style={{ position: 'absolute', left: centerX - 95 * unit, top: panelTop - 170 * unit, width: 190 * unit, height: 170 * unit }}
        />
      </Animated.View>

      {layout.showBrand ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.words,
            { top: top + 12 },
            { opacity: wordsOpacity, transform: [{ translateY: intro.words.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] },
          ]}
        >
          <Text style={styles.brand} maxFontSizeMultiplier={1.15}>{brandName}</Text>
          {layout.showTagline ? (
            <Text style={[styles.tagline, unit > 1.1 && styles.taglineLarge]} maxFontSizeMultiplier={1.15}>
              {'Rác đúng thùng,\nđiểm đúng người.'}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}

      <Animated.View style={[styles.panel, { top: panelAt, transform: [{ translateY: panelShift }] }]}>
        <View style={styles.form}>{children}</View>
      </Animated.View>

      <Animated.View pointerEvents="none" style={[styles.scene, { height: panelTop + BEHIND_PANEL, transform: [{ translateY: sceneShift }] }]}>
        <MascotArms rig={rig} x={centerX} y={panelTop - 4} />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.panel, overflow: 'hidden' },
  scene: { position: 'absolute', left: 0, right: 0, top: 0 },
  words: { position: 'absolute', left: 20, right: 20 },
  brand: { fontFamily: fontFamilies.bold, fontSize: 15, lineHeight: 22, color: colors.onAccent },
  tagline: { fontFamily: fontFamilies.extrabold, fontSize: 31, lineHeight: 40, letterSpacing: -0.5, color: colors.onAccent, marginTop: 2 },
  taglineLarge: { fontSize: 40, lineHeight: 52 },
  confetti: { position: 'absolute', width: 12, height: 9, borderRadius: 3 },
  panel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    backgroundColor: colors.panel,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    overflow: 'hidden',
  },
  form: { flex: 1, width: '100%', maxWidth: 520 },
});
