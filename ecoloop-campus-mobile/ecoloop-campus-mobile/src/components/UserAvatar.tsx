import React, { useEffect, useState } from 'react';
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

function CachedSvg({ uri, onError }: { uri: string; onError: () => void }) {
  const [xml, setXml] = useState<string | null>(() => svgCache.get(uri) ?? null);
  useEffect(() => {
    const cached = svgCache.get(uri);
    setXml(cached ?? null);
    if (cached) return;
    let active = true;
    fetchText(uri)
      .then(text => {
        svgCache.set(uri, text);
        if (active) setXml(text);
      })
      .catch(() => { if (active) onError(); });
    return () => { active = false; };
    // onError chỉ báo lỗi về khung avatar, không cần tải lại khi hàm này đổi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri]);
  return xml ? <SvgXml xml={xml} width="100%" height="100%" onError={onError} /> : null;
}

type Props = {
  avatarKey?: string;
  avatarUrl?: string;
  avatarOptions?: AvatarOption[];
  size?: number;
};

export function UserAvatar({ avatarKey, avatarUrl, avatarOptions, size = 224 }: Props) {
  const option = resolveAvatarOption(avatarKey, avatarOptions);
  const imageUri = avatarUrl || option.imageUrl;
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUri]);
  const showImage = Boolean(imageUri) && !failed;
  // Image của React Native không đọc được SVG, trong khi ảnh mẫu của trường là SVG.
  const isSvg = /\.svg(\?|$)/i.test(imageUri ?? '');
  // Khung co theo cỡ avatar và nằm trọn trong ô size x size, nên không đè lên phần tử bên cạnh.
  const frameRadius = Math.round(size * 0.26);

  return (
    <View style={[styles.frame, { width: size, height: size, borderRadius: frameRadius, backgroundColor: option.background }]}>
      {showImage && imageUri && isSvg ? (
        <CachedSvg uri={imageUri} onError={() => setFailed(true)} />
      ) : showImage ? (
        <Image source={{ uri: imageUri }} style={styles.image} resizeMode="cover" onError={() => setFailed(true)} />
      ) : (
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
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderColor: colors.line,
    overflow: 'hidden',
  },
  image: {
    width: '100%',
    height: '100%',
  },
});
