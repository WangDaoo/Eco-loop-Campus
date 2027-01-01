import React, { useEffect, useState } from 'react';
import { Image, StyleProp, ImageStyle, View } from 'react-native';
import { SvgXml, fetchText } from 'react-native-svg';

/** Ảnh SVG đã tải, dùng lại giữa các màn để ảnh không nháy trống mỗi lần mở. */
const svgCache = new Map<string, string>();

/** Image của React Native không đọc được SVG, trong khi ảnh mẫu của trường là SVG. */
export function isSvgUri(uri?: string) {
  return /\.svg(\?|$)/i.test(uri ?? '');
}

type CachedSvgProps = {
  uri: string;
  /** Đổi giá trị để tải lại sau khi lỗi. */
  retryKey?: number;
  resizeMode?: 'cover' | 'contain';
  onLoad?: () => void;
  onError?: () => void;
};

export function CachedSvg({ uri, retryKey = 0, resizeMode = 'contain', onLoad, onError }: CachedSvgProps) {
  const [xml, setXml] = useState<string | null>(() => svgCache.get(uri) ?? null);
  useEffect(() => {
    const cached = svgCache.get(uri);
    setXml(cached ?? null);
    if (cached) return;
    let active = true;
    fetchText(uri)
      .then(text => {
        if (!text) throw new Error('Ảnh SVG rỗng');
        svgCache.set(uri, text);
        if (!active) return;
        setXml(text);
        onLoad?.();
      })
      .catch(() => { if (active) onError?.(); });
    return () => { active = false; };
    // retryKey thay đổi khi thử lại; onLoad và onError chỉ báo kết quả, không cần phụ thuộc.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uri, retryKey]);
  return xml ? (
    <SvgXml
      xml={xml}
      width="100%"
      height="100%"
      preserveAspectRatio={resizeMode === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet'}
      onError={onError}
    />
  ) : null;
}

type Props = {
  uri: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: 'cover' | 'contain';
  onError?: () => void;
};

/** Ảnh lấy từ máy chủ: ảnh chụp (JPG, PNG) hoặc ảnh mẫu SVG. */
export function RemoteImage({ uri, style, resizeMode = 'cover', onError }: Props) {
  if (isSvgUri(uri)) {
    return (
      <View style={[style, { overflow: 'hidden' }]}>
        <CachedSvg uri={uri} resizeMode={resizeMode} onError={onError} />
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode={resizeMode} onError={onError} />;
}
