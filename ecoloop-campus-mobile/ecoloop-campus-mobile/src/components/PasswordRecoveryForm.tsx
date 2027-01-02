import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { MIN_PASSWORD_LENGTH } from '../services/accountForm';
import { createBackendMobileStore } from '../services/backendMobileStore';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { AppButton } from './AppButton';
import { Text } from './AppText';
import { Notice } from './Notice';
import { TextField } from './TextField';

const CODE_LENGTH = 8;

type Step = 'email' | 'reset' | 'done';

export function PasswordRecoveryForm({ initialEmail = '', onClose }: { initialEmail?: string; onClose: () => void }) {
  const store = useMemo(() => createBackendMobileStore(), []);
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  // A second code cancels the first one, so a fast double tap must not ask for two.
  const busyRef = useRef(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const editEmail = () => {
    setError('');
    setNotice('');
    setStep('email');
  };

  // The form replaces the sign-in fields on the first screen, so without this the back button closes the app.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (busy) return true;
      if (step === 'reset') {
        editEmail();
      } else {
        onClose();
      }
      return true;
    });
    return () => subscription.remove();
  }, [busy, onClose, step]);

  const run = async (action: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const sendCode = () =>
    run(async () => {
      setNotice(await store.requestPasswordRecovery(email.trim()));
      setCode('');
      setStep('reset');
    });

  const resetPassword = () =>
    run(async () => {
      await store.resetPassword(email.trim(), code, password);
      setPassword('');
      setCode('');
      setNotice('');
      setStep('done');
    });

  if (step === 'done') {
    return (
      <View style={styles.form}>
        <Notice tone="success" title="Đã đặt lại mật khẩu" message="Đăng nhập bằng mật khẩu mới để tiếp tục." />
        <AppButton title="Đăng nhập" onPress={onClose} />
      </View>
    );
  }

  return (
    <View style={styles.form}>
      <View>
        <Text accessibilityRole="header" style={typeScale.title}>Khôi phục mật khẩu</Text>
        <Text style={styles.lead}>
          {step === 'email'
            ? 'Nhập email của tài khoản. Hệ thống sẽ gửi một mã 8 chữ số để bạn đặt mật khẩu mới.'
            : 'Nhập mã trong email và đặt mật khẩu mới.'}
        </Text>
      </View>

      {error ? <Notice tone="danger" title="Chưa thực hiện được" message={error} /> : null}
      {!error && notice ? <Notice tone="info" title="Kiểm tra hộp thư" message={notice} /> : null}

      <TextField
        label="Email"
        icon="mail-outline"
        placeholder="ten@utehy.edu.vn"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        keyboardType="email-address"
        editable={!busy && step === 'email'}
        value={email}
        onChangeText={setEmail}
      />
      {step === 'reset' ? (
        <>
          <TextField
            label="Mã khôi phục"
            icon="keypad-outline"
            placeholder="8 chữ số"
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            value={code}
            onChangeText={setCode}
          />
          <TextField
            label="Mật khẩu mới"
            icon="lock-closed-outline"
            helper={`Ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`}
            password
            value={password}
            onChangeText={setPassword}
          />
          <AppButton
            title="Đặt lại mật khẩu"
            loading={busy}
            disabled={code.length !== CODE_LENGTH || password.length < MIN_PASSWORD_LENGTH}
            onPress={() => void resetPassword()}
          />
          <View style={styles.codeActions}>
            <AppButton title="Gửi lại mã" variant="light" style={styles.codeAction} disabled={busy} onPress={() => void sendCode()} />
            <AppButton title="Sửa email" variant="light" style={styles.codeAction} disabled={busy} onPress={editEmail} />
          </View>
        </>
      ) : (
        <AppButton title="Gửi mã qua email" loading={busy} disabled={!email.includes('@')} onPress={() => void sendCode()} />
      )}
      <AppButton title="Quay lại đăng nhập" variant="ghost" disabled={busy} onPress={onClose} />
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 16 },
  codeActions: { flexDirection: 'row', gap: 10 },
  codeAction: { flex: 1 },
  lead: { ...typeScale.body, color: colors.ink2, marginTop: 4 },
});
