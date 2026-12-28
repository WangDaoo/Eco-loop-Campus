import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { Text } from './AppText';
import type { IconName } from './AppButton';
import { BOTTOM_TAB_BAR_HEIGHT } from './layoutMetrics';

type TabLook = { label: string; icon: IconName };

const tabs: Record<string, TabLook> = {
  Home: { label: 'Trang chủ', icon: 'home' },
  Rewards: { label: 'Đổi quà', icon: 'gift' },
  Submit: { label: 'Gửi rác', icon: 'camera' },
  Scanner: { label: 'Quét QR', icon: 'qr-code' },
  Map: { label: 'Bản đồ', icon: 'map' },
  Profile: { label: 'Cá nhân', icon: 'person' },
  History: { label: 'Lịch sử', icon: 'time' },
  Duty: { label: 'Ca trực', icon: 'clipboard' },
};

/** Việc chính của mỗi vai trò (sinh viên gửi rác, tình nguyện viên quét mã) nên luôn được tô đậm. */
const SCAN_TABS = ['Submit', 'Scanner'];

export function CustomTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const bottomPadding = insets.bottom;

  return (
    <View style={[styles.container, { paddingBottom: bottomPadding }]}>
      <View style={styles.navBar} accessibilityRole="tablist">
        {state.routes.map((route, index) => {
          const { options } = descriptors[route.key];
          const tab: TabLook = tabs[route.name] ?? { label: options.title ?? route.name, icon: 'ellipse' };
          const isFocused = state.index === index;
          const isScan = SCAN_TABS.includes(route.name);

          const onPress = () => {
            const event = navigation.emit({
              type: 'tabPress',
              target: route.key,
              canPreventDefault: true,
            });

            if (!isFocused && !event.defaultPrevented) {
              navigation.navigate(route.name);
            }
          };

          const onLongPress = () => {
            navigation.emit({
              type: 'tabLongPress',
              target: route.key,
            });
          };

          return (
            <Pressable
              key={route.key}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={options.tabBarAccessibilityLabel ?? tab.label}
              testID={options.tabBarTestID}
              onPress={onPress}
              onLongPress={onLongPress}
              hitSlop={4}
              style={({ pressed }) => [styles.navItem, pressed && styles.pressed]}
            >
              <View style={[styles.iconWrapper, isFocused && styles.iconWrapperActive, isScan && styles.iconWrapperScan]}>
                <Ionicons
                  name={tab.icon}
                  size={isFocused ? 26 : 23}
                  color={isScan ? colors.onBrand : colors.brand}
                />
              </View>
              <Text
                style={[styles.navLabel, isFocused && styles.navLabelActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                maxFontSizeMultiplier={1.2}
              >{tab.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    backgroundColor: colors.nav,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: BOTTOM_TAB_BAR_HEIGHT,
    paddingHorizontal: 4,
    backgroundColor: colors.nav,
  },
  navItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  iconWrapper: {
    width: 46,
    height: 46,
    borderRadius: 26,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapperActive: {
    width: 52,
    height: 52,
    borderWidth: 2,
    borderColor: colors.surface,
    backgroundColor: colors.navActive,
  },
  iconWrapperScan: {
    backgroundColor: colors.brand,
  },
  navLabel: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '600',
    color: colors.onAccent,
  },
  navLabelActive: {
    fontWeight: '700',
    color: colors.ink,
  },
  pressed: {
    opacity: 0.6,
  },
});
