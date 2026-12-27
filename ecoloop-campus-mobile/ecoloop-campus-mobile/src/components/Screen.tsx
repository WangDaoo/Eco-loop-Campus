import React, { useCallback, useContext, useRef, useState } from 'react';
import { RefreshControl, ScrollView, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
import { BottomTabBarHeightContext } from '@react-navigation/bottom-tabs';
import { useIsFocused, useNavigation, useNavigationState, useRoute, useScrollToTop } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppContext } from '../context/AppContext';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { IconButton } from './AppButton';
import { Text } from './AppText';
import { DEFAULT_BOTTOM_CLEARANCE } from './layoutMetrics';
import { SyncStatusBadge } from './SyncStatusBadge';

export { BOTTOM_TAB_BAR_HEIGHT, DEFAULT_BOTTOM_CLEARANCE } from './layoutMetrics';

interface ScreenProps extends ViewProps {
  children: React.ReactNode;
  /** Tiêu đề cố định phía trên phần cuộn. Màn hình mở từ màn hình khác tự có nút quay lại. */
  title?: string;
  subtitle?: string;
  headerRight?: React.ReactNode;
  /** Tắt nút quay lại tự động, dùng cho đăng nhập. */
  back?: boolean;
  /** forest: đầu trang nền xanh đậm, chữ sáng. Chỉ dùng cho Trang chủ, Ca trực và đăng nhập. */
  tone?: 'canvas' | 'forest';
  /** Nội dung nền xanh đậm liền dưới tiêu đề và cuộn cùng trang. Chỉ có tác dụng khi tone là forest. */
  hero?: React.ReactNode;
  /** Nút hành động chính, luôn nằm trong tầm ngón tay ở đáy màn hình. */
  footer?: React.ReactNode;
  /** Kéo xuống để tải lại. Mặc định bật cho màn hình cuộn khi đã đăng nhập. */
  refreshable?: boolean;
  /** Việc tải thêm riêng của màn hình, chạy cùng lúc với tải lại dữ liệu chung. */
  onRefresh?: () => Promise<unknown> | void;
  noPadding?: boolean;
  scroll?: boolean;
  scrollEnabled?: boolean;
  scrollRef?: React.RefObject<ScrollView>;
  contentContainerStyle?: StyleProp<ViewStyle>;
  bottomClearance?: number;
}

export function Screen({
  children,
  title,
  subtitle,
  headerRight,
  back = true,
  tone = 'canvas',
  hero,
  footer,
  refreshable = true,
  onRefresh,
  style,
  noPadding = false,
  scroll = false,
  scrollEnabled = true,
  scrollRef,
  contentContainerStyle,
  bottomClearance = DEFAULT_BOTTOM_CLEARANCE,
  ...props
}: ScreenProps) {
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const { isAuthenticated, refresh, syncError, syncSource } = useAppContext();
  const ownScrollRef = useRef<ScrollView>(null);
  const activeScrollRef = scrollRef ?? ownScrollRef;
  // Chạm lại tab đang mở thì cuộn về đầu trang.
  useScrollToTop(activeScrollRef);

  const onForest = tone === 'forest';
  // Thanh tab đã tự chừa vùng an toàn dưới đáy, màn hình trong tab không cộng thêm lần nữa.
  const insideTabs = useContext(BottomTabBarHeightContext) !== undefined;
  const bottomInset = insideTabs || footer ? 0 : insets.bottom;
  const bottomPadding = bottomInset + bottomClearance;

  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refresh(), onRefresh?.()]);
    } finally {
      setRefreshing(false);
    }
  }, [onRefresh, refresh]);

  const content = (
    <View style={[scroll ? styles.scrollInner : styles.container, !noPadding && styles.padding, style]} {...props}>
      {children}
    </View>
  );

  return (
    <View style={styles.safeArea}>
      {isFocused ? <StatusBar style={onForest ? 'light' : 'dark'} /> : null}
      {title ? (
        <ScreenHeader title={title} subtitle={subtitle} right={headerRight} back={back} onForest={onForest} topInset={insets.top} />
      ) : (
        <View style={{ height: insets.top, backgroundColor: onForest ? colors.forest900 : colors.canvas }} />
      )}
      {isAuthenticated ? <SyncStatusBadge syncSource={syncSource} syncError={syncError} onRetry={refresh} /> : null}
      {scroll ? (
        <ScrollView
          ref={activeScrollRef}
          style={styles.container}
          scrollEnabled={scrollEnabled}
          contentContainerStyle={[styles.scrollContent, contentContainerStyle, { paddingBottom: bottomPadding }]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          refreshControl={
            isAuthenticated && refreshable ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                colors={[colors.forest600]}
                tintColor={onForest ? colors.lime : colors.forest600}
              />
            ) : undefined
          }
        >
          {onForest && hero ? <View style={styles.hero}>{hero}</View> : null}
          {content}
        </ScrollView>
      ) : (
        <View style={[styles.container, { paddingBottom: bottomInset }]}>{content}</View>
      )}
      {footer ? (
        <View style={[styles.footer, { paddingBottom: (insideTabs ? 0 : insets.bottom) + 12 }]}>{footer}</View>
      ) : null}
    </View>
  );
}

function ScreenHeader({
  title,
  subtitle,
  right,
  back,
  onForest,
  topInset,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  back: boolean;
  onForest: boolean;
  topInset: number;
}) {
  const navigation = useNavigation();
  const route = useRoute();
  const isPushed = useNavigationState(state => state.type === 'stack' && state.routes.findIndex(item => item.key === route.key) > 0);
  const showBack = back && isPushed;

  return (
    <View style={[styles.header, onForest && styles.headerOnForest, { paddingTop: topInset }]}>
      <View style={[styles.headerRow, showBack && styles.headerRowWithBack]}>
        {showBack ? <IconButton icon="arrow-back" label="Quay lại" onForest={onForest} onPress={() => navigation.goBack()} /> : null}
        <View style={styles.headerText}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[showBack ? typeScale.heading : typeScale.title, onForest && styles.titleOnForest]}
          >
            {title}
          </Text>
          {subtitle ? <Text numberOfLines={1} style={[styles.subtitle, onForest && styles.subtitleOnForest]}>{subtitle}</Text> : null}
        </View>
        {right ? <View style={styles.headerRight}>{right}</View> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  container: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  scrollInner: {
    flexGrow: 1,
    backgroundColor: colors.canvas,
  },
  padding: {
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 16,
  },
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: colors.canvas,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  headerOnForest: {
    backgroundColor: colors.forest900,
    borderBottomColor: colors.forest900,
  },
  headerRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingLeft: 16,
    paddingRight: 8,
    paddingVertical: 6,
  },
  headerRowWithBack: {
    paddingLeft: 6,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingRight: 8,
  },
  titleOnForest: {
    color: colors.onForest,
  },
  subtitle: {
    ...typeScale.caption,
    color: colors.ink3,
  },
  subtitleOnForest: {
    color: colors.onForest2,
  },
  hero: {
    backgroundColor: colors.forest900,
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 24,
  },
  footer: {
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
});
