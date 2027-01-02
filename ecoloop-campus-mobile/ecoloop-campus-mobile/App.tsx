import React from 'react';
import { View } from 'react-native';
import { useFonts } from 'expo-font';
import { Ionicons } from '@expo/vector-icons';
import { BeVietnamPro_400Regular } from '@expo-google-fonts/be-vietnam-pro/400Regular';
import { BeVietnamPro_500Medium } from '@expo-google-fonts/be-vietnam-pro/500Medium';
import { BeVietnamPro_600SemiBold } from '@expo-google-fonts/be-vietnam-pro/600SemiBold';
import { BeVietnamPro_700Bold } from '@expo-google-fonts/be-vietnam-pro/700Bold';
import { BeVietnamPro_800ExtraBold } from '@expo-google-fonts/be-vietnam-pro/800ExtraBold';
import { DefaultTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AppProvider, useAppContext } from './src/context/AppContext';
import { RootStackParamList, StudentTabParamList, VolunteerTabParamList } from './src/types';
import SplashScreen from './src/screens/SplashScreen';
import LoginScreen from './src/screens/LoginScreen';
import RegisterScreen from './src/screens/RegisterScreen';
import CompleteProfileScreen from './src/screens/CompleteProfileScreen';
import HomeScreen from './src/screens/HomeScreen';
import MapScreen from './src/screens/MapScreen';
import ScannerScreen from './src/screens/ScannerScreen';
import RewardsScreen from './src/screens/RewardsScreen';
import ProfileScreen from './src/screens/ProfileScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import LeaderboardScreen from './src/screens/LeaderboardScreen';
import MomentsScreen from './src/screens/MomentsScreen';
import AboutScreen from './src/screens/AboutScreen';
import VolunteerDutyScreen from './src/screens/VolunteerDutyScreen';
import SubmitScreen from './src/screens/SubmitScreen';
import DailyToolsScreen from './src/screens/DailyToolsScreen';
import EngagementScreen from './src/screens/EngagementScreen';
import { CustomTabBar } from './src/components/CustomTabBar';
import { ToastProvider } from './src/components/Toast';
import { colors } from './src/theme/colors';

/** Nền điều hướng cùng màu với trang để không nháy trắng khi chuyển màn hình. */
const navigationTheme = {
  ...DefaultTheme,
  colors: { ...DefaultTheme.colors, background: colors.canvas, card: colors.surface, text: colors.ink, border: colors.line, primary: colors.brand },
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const StudentTab = createBottomTabNavigator<StudentTabParamList>();
const VolunteerTab = createBottomTabNavigator<VolunteerTabParamList>();

function StudentTabs() {
  return (
    <StudentTab.Navigator
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <StudentTab.Screen name="Home" component={HomeScreen} options={{ title: 'Trang chủ' }} />
      <StudentTab.Screen name="Rewards" component={RewardsScreen} options={{ title: 'Đổi thưởng' }} />
      <StudentTab.Screen name="Submit" component={SubmitScreen} options={{ title: 'Gửi rác' }} />
      <StudentTab.Screen name="Map" component={MapScreen} options={{ title: 'Bản đồ' }} />
      <StudentTab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Cá nhân' }} />
    </StudentTab.Navigator>
  );
}

function VolunteerTabs() {
  return (
    <VolunteerTab.Navigator
      tabBar={props => <CustomTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <VolunteerTab.Screen name="Duty" component={VolunteerDutyScreen} options={{ title: 'Ca trực' }} />
      <VolunteerTab.Screen name="History" component={HistoryScreen} options={{ title: 'Lịch sử' }} />
      <VolunteerTab.Screen name="Scanner" component={ScannerScreen} options={{ title: 'Quét mã' }} />
      <VolunteerTab.Screen name="Profile" component={ProfileScreen} options={{ title: 'Cá nhân' }} />
    </VolunteerTab.Navigator>
  );
}

function MainTabs() {
  const { currentUser } = useAppContext();
  return currentUser.role === 'volunteer' || currentUser.role === 'admin' ? <VolunteerTabs /> : <StudentTabs />;
}

function RootNavigator() {
  const { isAuthenticated, currentUser } = useAppContext();

  return (
    <NavigationContainer theme={navigationTheme}>
      <Stack.Navigator screenOptions={{ headerShown: false }} initialRouteName="Splash">
        {!isAuthenticated ? (
          <>
            <Stack.Screen name="Splash" component={SplashScreen} />
            <Stack.Screen name="Login" component={LoginScreen} />
            <Stack.Screen name="Register" component={RegisterScreen} />
          </>
        ) : currentUser.requiresProfileCompletion ? (
          <Stack.Screen name="CompleteProfile" component={CompleteProfileScreen} />
        ) : (
          <>
            <Stack.Screen name="MainTabs" component={MainTabs} />
            <Stack.Screen name="History" component={HistoryScreen} />
            <Stack.Screen name="DailyTools" component={DailyToolsScreen} />
            <Stack.Screen name="Engagement" component={EngagementScreen} />
            <Stack.Screen name="Moments" component={MomentsScreen} />
            <Stack.Screen name="Rewards" component={RewardsScreen} />
            <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
            <Stack.Screen name="About" component={AboutScreen} />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    ...Ionicons.font,
    BeVietnamPro_400Regular,
    BeVietnamPro_500Medium,
    BeVietnamPro_600SemiBold,
    BeVietnamPro_700Bold,
    BeVietnamPro_800ExtraBold,
  });

  // Giữ đúng màu màn hình chờ của hệ điều hành trong lúc nạp phông. Phông lỗi thì vẫn mở app bằng phông hệ thống.
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: colors.splash }} />;

  return (
    <SafeAreaProvider>
      <AppProvider>
        <ToastProvider>
          <RootNavigator />
        </ToastProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
