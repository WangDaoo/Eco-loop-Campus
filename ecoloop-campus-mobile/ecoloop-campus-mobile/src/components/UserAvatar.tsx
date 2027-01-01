import React, { useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Svg, SvgXml, fetchText, Rect, Path, Circle, Ellipse } from 'react-native-svg';
import { DEFAULT_AVATAR_PRESETS, visibleAvatarPresets } from '../data/avatarPresets';
import { colors } from '../theme/colors';
import { AvatarPreset } from '../types';

export type AvatarOption = AvatarPreset;

export const AVATAR_OPTIONS: AvatarOption[] = DEFAULT_AVATAR_PRESETS;

export function resolveAvatarOption(avatarKey?: string, avatarOptions: AvatarOption[] = AVATAR_OPTIONS) {
  const options = visibleAvatarPresets(avatarOptions);
  return options.find(option => option.key === avatarKey) || options[0] || AVATAR_OPTIONS[0];
}

/** Ảnh mẫu đã tải, dùng lại giữa các màn để avatar không nháy trống mỗi lần mở. */
const svgCache = new Map<string, string>();

const MAX_LOAD_RETRIES = 2; // 3 lần thử tổng cộng (0, 1, 2)

type CachedSvgProps = { uri: string; retryKey: number; onLoad: () => void; onError: () => void };

function CachedSvg({ uri, retryKey, onLoad, onError }: CachedSvgProps) {
  const [xml, setXml] = useState<string | null>(() => svgCache.get(uri) ?? null);
  useEffect(() => {
    const cached = svgCache.get(uri);
    setXml(cached ?? null);
    if (cached) return;
    let active = true;
    fetchText(uri)
      .then(text => {
        svgCache.set(uri, text);
        if (!active) return;
        setXml(text);
        onLoad();
      })
      .catch(() => { if (active) onError(); });
    return () => { active = false; };
    // retryKey thay đổi khi thử lại; onLoad và onError chỉ báo kết quả, không cần phụ thuộc.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, retryKey]);
  return xml ? <SvgXml xml={xml} width="100%" height="100%" onError={onError} /> : null;
}

function DefaultFace({ option }: { option: AvatarOption }) {
  return (
    <Svg viewBox="0 0 100 100" width="100%" height="100%">
      <Rect x="0" y="0" width="100" height="100" fill={option.tile} />
      <Path d="M50 15 C 20 15, 10 40, 10 60 C 10 80, 25 90, 50 90 C 75 90, 90 80, 90 60 C 90 40, 80 15, 50 15 Z" fill="none" stroke={option.face} strokeWidth="4" />
      <Circle cx="15" cy="55" r="9" fill="white" stroke={option.face} strokeWidth="4" />
      <Circle cx="85" cy="55" r="9" fill="white" stroke={option.face} strokeWidth="4" />
      <Path d="M50 15 C 20 15, 10 40, 10 60 C 10 80, 25 90, 50 90 C 75 90, 90 80, 90 60 C 90 40, 80 15, 50 15 Z" fill="white" />
      <Ellipse cx="38" cy="45" rx="5" ry="3" fill={option.face} transform="rotate(20 38 45)" />
      <Ellipse cx="62" cy="45" rx="5" ry="3" fill={option.face} transform="rotate(-20 62 45)" />
      <Path d="M45 52 Q 50 56 55 52" fill="none" stroke={option.face} strokeWidth="3" strokeLinecap="round" />
      <Path d="M48 15 Q 50 5 52 15" fill="none" stroke={option.accent} strokeWidth="4" strokeLinecap="round" />
      <Path d="M70 15 C 75 10, 85 10, 80 20 C 75 25, 65 20, 70 15 Z" fill="none" stroke={option.accent} strokeWidth="3" />
      <Path d="M80 25 C 85 20, 95 20, 90 30 C 85 35, 75 30, 80 25 Z" fill="none" stroke={option.accent} strokeWidth="3" />
    </Svg>
  );
}

type Props = {
  avatarKey?: string;
  avatarUrl?: string;
  avatarOptions?: AvatarOption[];
  size?: number;
};

export function UserAvatar({ avatarKey, avatarUrl, avatarOptions, size = 224 }: Props) {
  const option = resolveAvatarOption(avatarKey, avatarOptions);
  // Chỉ dùng ảnh preset khi avatarKey khớp rõ ràng; không có key → mặt mặc định được vẽ.
  const imageUri = avatarUrl || (avatarKey && option.key === avatarKey ? option.imageUrl : undefined);

  // Thử lại khi tải ảnh thất bại (tối đa MAX_LOAD_RETRIES lần), huỷ khi unmount.
  const retryTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const [failCount, setFailCount] = useState(0);
  const [retryKey, setRetryKey] = useState(0);
  const [finallyFailed, setFinallyFailed] = useState(false);
  // Đã lỗi ít nhất một lần: vẽ mặt mặc định trong lúc thử lại, để khung không trống vài giây.
  const [waitingRetry, setWaitingRetry] = useState(false);

  useEffect(() => {
    setFailCount(0);
    setRetryKey(0);
    setFinallyFailed(false);
    setWaitingRetry(false);
    return () => { clearTimeout(retryTimerRef.current); };
  }, [imageUri]);

  const handleLoad = () => setWaitingRetry(false);

  const handleLoadError = () => {
    clearTimeout(retryTimerRef.current);
    if (failCount >= MAX_LOAD_RETRIES) {
      setFinallyFailed(true);
    } else {
      setWaitingRetry(true);
      const delay = 1500 * (failCount + 1); // 1.5 s, 3 s
      retryTimerRef.current = setTimeout(() => {
        setFailCount(c => c + 1);
        setRetryKey(k => k + 1);
      }, delay);
    }
  };

  const showImage = Boolean(imageUri) && !finallyFailed;
  // Image của React Native không đọc được SVG, trong khi ảnh mẫu của trường là SVG.
  const isSvg = /\.svg(\?|$)/i.test(imageUri ?? '');
  // Khung co theo cỡ avatar và nằm trọn trong ô size x size, nên không đè lên phần tử bên cạnh.
  const frameRadius = Math.round(size * 0.26);

  return (
    <View style={[styles.frame, { width: size, height: size, borderRadius: frameRadius, backgroundColor: option.background }]}>
      {!showImage || waitingRetry ? (
        <View style={StyleSheet.absoluteFill}>
          <DefaultFace option={option} />
        </View>
      ) : null}
      {showImage && imageUri && isSvg ? (
        <CachedSvg uri={imageUri} retryKey={retryKey} onLoad={handleLoad} onError={handleLoadError} />
      ) : showImage ? (
        <Image key={retryKey} source={{ uri: imageUri }} style={styles.image} resizeMode="cover" onLoad={handleLoad} onError={handleLoadError} />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 2,
    borderColor: colors.surface,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
