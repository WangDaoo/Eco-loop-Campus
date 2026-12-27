import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../theme/colors';
import { Text } from './AppText';
import type { IconName } from './AppButton';
import { BOTTOM_TAB_BAR_HEIGHT } from './layoutMetrics';

type TabLook = { label: string; icon: IconName; activeIcon: IconName };

const tabs: Record<string, TabLook> = {
  Home: { label: 'Trang chủ', icon: 'home-outline', activeIcon: 'home' },
  Rewards: { label: 'Đổi quà', icon: 'gift-outline', activeIcon: 'gift' },
  Submit: { label: 'Gửi rác', icon: 'camera', activeIcon: 'camera' },
  Scanner: { label: 'Quét QR', icon: 'qr-code', activeIcon: 'qr-code' },
  Map: { label: 'Bản đồ', icon: 'map-outline', activeIcon: 'map' },
  Profile: { label: 'Cá nhân', icon: 'person-outline', activeIcon: 'person' },
  History: { label: 'Lịch sử', icon: 'time-outline', activeIcon: 'time' },
  Duty: { label: 'Ca trực', icon: 'clipboard-outline', activeIcon: 'clipboard' },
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
          const tab = tabs[route.name] ?? { label: options.title ?? route.name, icon: 'ellipse-outline', activeIcon: 'ellipse' };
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
                  name={isFocused ? tab.activeIcon : tab.icon}
                  size={isScan ? 20 : 22}
                  color={isScan ? colors.lime : isFocused ? colors.forest800 : colors.ink3}
                />
              </View>
              <Text style={[styles.navLabel, isFocused && styles.navLabelActive]} numberOfLines={1}>{tab.label}</Text>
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
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: BOTTOM_TAB_BAR_HEIGHT,
    paddingHorizontal: 4,
    backgroundColor: colors.surface,
  },
  navItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconWrapper: {
    width: 52,
    height: 30,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapperActive: {
    backgroundColor: colors.lime,
  },
  iconWrapperScan: {
    backgroundColor: colors.forest800,
  },
  navLabel: {
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500',
    color: colors.ink2,
  },
  navLabelActive: {
    fontWeight: '600',
    color: colors.ink,
  },
  pressed: {
    opacity: 0.6,
  },
});
