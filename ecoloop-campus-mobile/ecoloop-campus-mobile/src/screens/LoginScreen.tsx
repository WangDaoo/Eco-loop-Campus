import React, { useEffect, useRef, useState } from 'react';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Keyboard, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useIsFocused } from '@react-navigation/native';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { LoginScene } from '../components/LoginScene';
import { Notice } from '../components/Notice';
import { PasswordRecoveryForm } from '../components/PasswordRecoveryForm';
import { SegmentedControl } from '../components/SegmentedControl';
import { TextField } from '../components/TextField';
import { RootStackParamList } from '../types';
import { useAppContext } from '../context/AppContext';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';

type Props = NativeStackScreenProps<RootStackParamList, 'Login'>;
type LoginRole = 'student' | 'volunteer';

const APP_NAME = 'Eco-loop Campus';
const LOGIN_FAILURE_MESSAGE = 'Sai tài khoản, mật khẩu hoặc vai trò';

const roleOptions: ReadonlyArray<{ id: LoginRole; label: string }> = [
  { id: 'student', label: 'Sinh viên' },
  { id: 'volunteer', label: 'Tình nguyện viên' },
];

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export default function LoginScreen({ navigation }: Props) {
  const { signIn, isLoading, syncError, welcoming } = useAppContext();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const passwordRef = useRef<TextInput>(null);
  const [role, setRole] = useState<LoginRole>('student');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [failure, setFailure] = useState('');
  const [recovering, setRecovering] = useState(false);

  // Những gì linh vật cần biết để phản ứng theo người dùng.
  const [emailFocused, setEmailFocused] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [passwordShown, setPasswordShown] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [disappointed, setDisappointed] = useState(false);

  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardOpen(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!disappointed) return undefined;
    const timer = setTimeout(() => setDisappointed(false), 2300);
    return () => clearTimeout(timer);
  }, [disappointed]);

  useEffect(() => {
    setFailure('');
    setDisappointed(false);
  }, [email, password, role]);

  const mood = welcoming
    ? 'happy'
    : disappointed
      ? 'sad'
      : passwordFocused
        ? passwordShown ? 'peek' : 'hide'
        : emailFocused ? 'look' : 'idle';

  const handleSubmit = async () => {
    setSubmitted(true);
    if (isLoading || !email.trim() || !password.trim()) return;
    setFailure('');
    Keyboard.dismiss();
    try {
      await signIn(role, email, password);
    } catch (error) {
      const message = messageOf(error);
      setFailure(message.includes('vai trò') ? LOGIN_FAILURE_MESSAGE : message);
      setDisappointed(true);
    }
  };

  return (
    <LoginScene mood={mood} cap={role} typed={Math.min(email.length / 24, 1)} compact={keyboardOpen} brandName={APP_NAME}>
      {isFocused ? <StatusBar style="dark" /> : null}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 16 }]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {recovering ? (
          <PasswordRecoveryForm initialEmail={email.trim()} onClose={() => setRecovering(false)} />
        ) : (
          <>
            <Text accessibilityRole="header" style={[typeScale.title, styles.title]}>Đăng nhập</Text>

            <View style={styles.role}>
              <SegmentedControl label="Bạn đăng nhập với vai trò" options={roleOptions} value={role} onChange={setRole} />
              <Text style={styles.roleHint}>
                {role === 'student' ? 'Gửi rác, tích điểm và đổi quà.' : 'Trực trạm và xác nhận lượt gửi. Tài khoản cần được duyệt trước.'}
              </Text>
            </View>

            {failure ? (
              <Notice tone="danger" title="Không đăng nhập được" message={failure} />
            ) : syncError ? (
              <Notice
                tone={syncError.startsWith('Đã đổi mật khẩu') ? 'success' : 'warning'}
                title={syncError.startsWith('Đã đổi mật khẩu') ? 'Đổi mật khẩu thành công' : 'Cần chú ý'}
                message={syncError}
              />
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
              onFocus={() => setEmailFocused(true)}
              onBlur={() => setEmailFocused(false)}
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
              onFocus={() => setPasswordFocused(true)}
              onBlur={() => setPasswordFocused(false)}
              onRevealChange={setPasswordShown}
            />

            <AppButton title={welcoming ? 'Chào mừng bạn!' : isLoading ? 'Đang đăng nhập…' : 'Đăng nhập'} loading={isLoading && !welcoming} onPress={() => void handleSubmit()} />
            <View style={styles.links}>
              <AppButton title="Quên mật khẩu" variant="ghost" size="sm" onPress={() => setRecovering(true)} />
              <AppButton title="Tạo tài khoản" variant="ghost" size="sm" onPress={() => navigation.navigate('Register', { role })} />
            </View>
          </>
        )}
      </ScrollView>
    </LoginScene>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  content: { gap: 16, paddingHorizontal: 20, paddingTop: 24 },
  title: { color: colors.ink },
  role: { gap: 8 },
  roleHint: { ...typeScale.caption, color: colors.ink2 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginHorizontal: -12 },
});
