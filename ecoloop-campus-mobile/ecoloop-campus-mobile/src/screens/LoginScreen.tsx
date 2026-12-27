import React, { useEffect, useRef, useState } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Keyboard, StyleSheet, TextInput, View } from 'react-native';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { BrandMark } from '../components/BrandMark';
import { Notice } from '../components/Notice';
import { PasswordRecoveryForm } from '../components/PasswordRecoveryForm';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { TextField } from '../components/TextField';
import { RootStackParamList } from '../types';
import { useAppContext } from '../context/AppContext';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;
type LoginRole = 'student' | 'volunteer';

const LOGIN_FAILURE_MESSAGE = 'Sai tài khoản hoặc mật khẩu';

const roleOptions: ReadonlyArray<{ id: LoginRole; label: string }> = [
  { id: 'student', label: 'Sinh viên' },
  { id: 'volunteer', label: 'Tình nguyện viên' },
];

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export default function LoginScreen({ navigation }: Props) {
  const { signIn, isLoading, syncError } = useAppContext();
  const passwordRef = useRef<TextInput>(null);
  const [role, setRole] = useState<LoginRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState('');
  const [recovering, setRecovering] = useState(false);

  const handleSubmit = async () => {
    setSubmitted(true);
    if (isLoading || !email.trim() || !password.trim()) return;
    setFailure('');
    try {
      await signIn(role, email, password);
    } catch (error) {
      const message = messageOf(error);
      setFailure(message.includes('vai trò') ? LOGIN_FAILURE_MESSAGE : message);
    }
  };

  return (
    <Screen scroll tone="forest" hero={<BrandHero />}>
      {recovering ? (
        <PasswordRecoveryForm initialEmail={email.trim()} onClose={() => setRecovering(false)} />
      ) : (
        <>
          <Text accessibilityRole="header" style={typeScale.title}>Đăng nhập</Text>

          <View style={styles.role}>
            <SegmentedControl label="Bạn đăng nhập với vai trò" options={roleOptions} value={role} onChange={setRole} />
            <Text style={styles.roleHint}>
              {role === 'student' ? 'Gửi rác, tích điểm và đổi quà.' : 'Trực trạm và xác nhận lượt gửi. Tài khoản cần được duyệt trước.'}
            </Text>
          </View>

          {failure ? (
            <Notice tone="danger" title="Không đăng nhập được" message={failure} />
          ) : syncError ? (
            <Notice tone="warning" title="Cần chú ý" message={syncError} />
          ) : null}

          <TextField
            label="Email"
            icon="mail-outline"
            placeholder="ten@utehy.edu.vn"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => passwordRef.current?.focus()}
            error={submitted && !email.trim() ? 'Nhập email để đăng nhập.' : undefined}
            value={email}
            onChangeText={setEmail}
          />
          <TextField
            ref={passwordRef}
            label="Mật khẩu"
            icon="lock-closed-outline"
            password
            autoComplete="password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={() => void handleSubmit()}
            error={submitted && !password.trim() ? 'Nhập mật khẩu.' : undefined}
            value={password}
            onChangeText={setPassword}
          />

          <AppButton title={isLoading ? 'Đang đăng nhập…' : 'Đăng nhập'} loading={isLoading} onPress={() => void handleSubmit()} />
          <View style={styles.links}>
            <AppButton title="Quên mật khẩu" variant="ghost" size="sm" onPress={() => setRecovering(true)} />
            <AppButton title="Tạo tài khoản" variant="ghost" size="sm" onPress={() => navigation.navigate('Register')} />
          </View>
        </>
      )}
    </Screen>
  );
}

function BrandHero() {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => setTyping(true));
    const hidden = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);

  return (
    <View style={styles.hero}>
      <View style={styles.brandRow}>
        <BrandMark size={40} />
        <Text style={styles.brandName}>Eco-loop Campus</Text>
      </View>
      {/* Nhường chỗ cho ô mật khẩu khi bàn phím đang mở. */}
      {typing ? null : <Text style={styles.tagline}>Rác đúng thùng,{'\n'}điểm đúng người.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { gap: 24, paddingTop: 16, paddingBottom: 8 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandName: { ...typeScale.heading, color: colors.onForest },
  tagline: { ...typeScale.display, fontSize: 28, lineHeight: 38, color: colors.onForest },
  role: { gap: 8 },
  roleHint: { ...typeScale.caption, color: colors.ink2 },
  // Chữ của hai nút nằm thẳng mép với ô nhập phía trên.
  links: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -12 },
});
