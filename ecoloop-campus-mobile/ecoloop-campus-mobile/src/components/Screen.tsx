import React, { useCallback, useContext, useRef, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleProp, StyleSheet, View, ViewProps, ViewStyle } from 'react-native';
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
      {isFocused ? <StatusBar style="dark" /> : null}
      {title ? (
        <ScreenHeader title={title} subtitle={subtitle} right={headerRight} back={back} topInset={insets.top} />
      ) : (
        <View style={{ height: insets.top, backgroundColor: colors.canvas }} />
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
          // Bàn phím iPhone che nút ở đáy màn hình: vuốt trang là cất bàn phím để thấy lại nút.
          keyboardDismissMode={Platform.OS === 'ios' ? 'on-drag' : 'none'}
          refreshControl={
            isAuthenticated && refreshable ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => void handleRefresh()}
                colors={[colors.brand]}
                tintColor={colors.brand}
              />
            ) : undefined
          }
        >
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
  topInset,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
  back: boolean;
  topInset: number;
}) {
  const navigation = useNavigation();
  const route = useRoute();
  const isPushed = useNavigationState(state => state.type === 'stack' && state.routes.findIndex(item => item.key === route.key) > 0);
  const showBack = back && isPushed;

  return (
    <View style={[styles.header, { paddingTop: topInset }]}>
      <View style={[styles.headerRow, showBack && styles.headerRowWithBack]}>
        {showBack ? <IconButton icon="arrow-back" label="Quay lại" onPress={() => navigation.goBack()} /> : null}
        <View style={styles.headerText}>
          <Text
            accessibilityRole="header"
            numberOfLines={1}
            style={[showBack ? typeScale.heading : typeScale.title, styles.title]}
          >
            {title}
          </Text>
          {subtitle ? <Text numberOfLines={1} style={styles.subtitle}>{subtitle}</Text> : null}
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
    paddingTop: 10,
    gap: 16,
  },
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    backgroundColor: colors.canvas,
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
  title: {
    color: colors.brand,
  },
  subtitle: {
    ...typeScale.caption,
    color: colors.ink3,
  },
  footer: {
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 12,
    backgroundColor: colors.surface,
    borderTopWidth: 2,
    borderTopColor: colors.line,
  },
});
