import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import { buildCampusMapHtml } from '../services/campusMapHtml';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';
import { BinStation } from '../types';

type Props = {
  stations: BinStation[];
  selectedStationId?: string;
  focusRequestId?: number;
  onSelect?: (station: BinStation) => void;
  onGestureActiveChange?: (active: boolean) => void;
  style?: StyleProp<ViewStyle>;
};

export function CampusLeafletMap({
  stations,
  selectedStationId,
  focusRequestId = 0,
  onSelect,
  onGestureActiveChange,
  style,
}: Props) {
  const webViewRef = useRef<WebView>(null);
  const [loadError, setLoadError] = useState(false);
  const [loading, setLoading] = useState(true);
  const [retryKey, setRetryKey] = useState(0);

  const html = useMemo(
    () => buildCampusMapHtml(stations, selectedStationId),
    // selectedStationId thay đổi → không tải lại HTML, chỉ inject JS để focus
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stations],
  );

  useEffect(() => {
    if (!focusRequestId || !selectedStationId) return;
    const stationId = JSON.stringify(selectedStationId);
    webViewRef.current?.injectJavaScript(`window.focusStation && window.focusStation(${stationId}); true;`);
  }, [focusRequestId, selectedStationId]);

  function handleMessage(event: WebViewMessageEvent) {
    try {
      const message = JSON.parse(event.nativeEvent.data) as { type?: string; stationId?: string };
      if (message.type === 'MAP_GESTURE_START') {
        onGestureActiveChange?.(true);
        return;
      }
      if (message.type === 'MAP_GESTURE_END') {
        onGestureActiveChange?.(false);
        return;
      }
      if (message.type !== 'SELECT_STATION' || !message.stationId) return;
      const station = stations.find(station => station.id === message.stationId);
      if (station) onSelect?.(station);
    } catch {
      // Ignore malformed messages from the embedded map.
    }
  }

  function endMapGesture() {
    onGestureActiveChange?.(false);
  }

  function handleRetry() {
    setLoadError(false);
    setLoading(true);
    setRetryKey(k => k + 1);
  }

  return (
    <View
      style={[styles.shell, style]}
      onTouchStart={() => onGestureActiveChange?.(true)}
      onTouchEnd={endMapGesture}
      onTouchCancel={endMapGesture}
    >
      {!loadError && (
        <WebView
          key={retryKey}
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html }}
          javaScriptEnabled
          domStorageEnabled={false}
          scrollEnabled={false}
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
          onMessage={handleMessage}
          onLoadStart={() => { setLoading(true); setLoadError(false); }}
          onLoadEnd={() => setLoading(false)}
          onError={() => { setLoadError(true); setLoading(false); }}
          onTouchStart={() => onGestureActiveChange?.(true)}
          onTouchEnd={endMapGesture}
          onTouchCancel={endMapGesture}
          style={styles.webview}
        />
      )}
      {loading && !loadError && (
        <View style={styles.overlay}>
          <ActivityIndicator size="large" color={colors.forest600} />
        </View>
      )}
      {loadError && (
        <View style={styles.errorState}>
          <Text style={[typeScale.bodyStrong, styles.errorTitle]}>Không tải được bản đồ</Text>
          <Text style={[typeScale.caption, styles.errorMessage]}>Kiểm tra kết nối rồi thử lại.</Text>
          <Pressable
            accessibilityRole="button"
            onPress={handleRetry}
            style={({ pressed }) => [styles.retryBtn, pressed && styles.retryBtnPressed]}
          >
            <Text style={[typeScale.label, styles.retryText]}>Thử lại</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.canvas },
  webview: { flex: 1, backgroundColor: 'transparent' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.canvas,
  },
  errorState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 24,
  },
  errorTitle: { color: colors.ink, textAlign: 'center' },
  errorMessage: { color: colors.ink2, textAlign: 'center' },
  retryBtn: {
    marginTop: 4,
    borderWidth: 1,
    borderColor: colors.lineStrong,
    borderRadius: radius.sm,
    paddingHorizontal: 20,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  retryBtnPressed: { backgroundColor: colors.surfaceSunken },
  retryText: { color: colors.ink },
});
