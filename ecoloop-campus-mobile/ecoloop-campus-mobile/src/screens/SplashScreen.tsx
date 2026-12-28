import React, { useEffect, useRef } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { Animated, Easing, StyleSheet } from 'react-native';
import { Text } from '../components/AppText';
import { MascotImage } from '../components/Notice';
import { useAppContext } from '../context/AppContext';
import { RootStackParamList } from '../types';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';

type Props = NativeStackScreenProps<RootStackParamList, 'Splash'>;

const MIN_VISIBLE_MS = 900;
const RESTORE_LIMIT_MS = 6000;

export default function SplashScreen({ navigation }: Props) {
  const { isLoading } = useAppContext();
  const enter = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(enter, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [enter]);

  // Đang khôi phục phiên cũ thì chờ thêm, tránh nháy màn đăng nhập với người đã đăng nhập.
  // Mạng chậm quá thì vẫn mở đăng nhập; phiên khôi phục xong sẽ tự vào app.
  useEffect(() => {
    const timer = setTimeout(() => navigation.replace('Login'), isLoading ? RESTORE_LIMIT_MS : MIN_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [isLoading, navigation]);

  return (
    <LinearGradient colors={[colors.splash, colors.panel, colors.okSoft]} style={styles.container}>
      <StatusBar style="dark" />
      <Animated.View
        style={[
          styles.brand,
          { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] },
        ]}
      >
        <MascotImage name="recycle" size={168} />
        <Text style={styles.title}>Eco-loop Campus</Text>
        <Text style={styles.subtitle}>Tái chế thông minh. Sống xanh hơn.</Text>
      </Animated.View>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  brand: { alignItems: 'center' },
  title: { ...typeScale.title, fontSize: 28, lineHeight: 38, color: colors.brand, marginTop: 12 },
  subtitle: { ...typeScale.body, color: colors.ink2, marginTop: 4, textAlign: 'center' },
});
