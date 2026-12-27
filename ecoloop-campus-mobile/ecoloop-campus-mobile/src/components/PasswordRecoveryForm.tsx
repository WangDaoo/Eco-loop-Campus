import React, { useMemo, useState } from "react";
import { Text, TextInput, View } from "react-native";
import { AppButton } from "./AppButton";
import { createBackendMobileStore } from "../services/backendMobileStore";
import { colors, radius } from "../theme/colors";

export function PasswordRecoveryForm({ onClose }: { onClose: () => void }) {
  const store = useMemo(() => createBackendMobileStore(), []);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const fieldStyle = {
    backgroundColor: colors.white,
    borderRadius: radius.md,
    padding: 14,
    color: colors.ink,
  };

  const submit = async () => {
    setBusy(true);
    try {
      if (!sent) {
        setMessage(await store.requestPasswordRecovery(email));
        setSent(true);
      } else {
        await store.resetPassword(email, code, password);
        setSent(false);
        setPassword("");
        setCode("");
        setMessage(
          "Đã đặt lại mật khẩu. Quay lại đăng nhập bằng mật khẩu mới.",
        );
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Text style={{ color: colors.ink, fontSize: 24, fontWeight: "800" }}>
        Khôi phục mật khẩu
      </Text>
      <TextInput
        accessibilityLabel="Email khôi phục"
        placeholder="Email"
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        keyboardType="email-address"
        editable={!busy && !sent}
        value={email}
        onChangeText={setEmail}
        style={fieldStyle}
      />
      {sent && (
        <>
          <TextInput
            accessibilityLabel="Mã khôi phục"
            placeholder="Mã 8 chữ số trong email"
            placeholderTextColor={colors.muted}
            keyboardType="number-pad"
            autoComplete="one-time-code"
            maxLength={8}
            value={code}
            onChangeText={setCode}
            style={fieldStyle}
          />
          <TextInput
            accessibilityLabel="Mật khẩu mới"
            placeholder="Mật khẩu mới (ít nhất 6 ký tự)"
            placeholderTextColor={colors.muted}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            style={fieldStyle}
          />
        </>
      )}
      {message ? (
        <Text accessibilityLiveRegion="polite" style={{ color: colors.ink }}>
          {message}
        </Text>
      ) : null}
      <AppButton
        title={
          busy
            ? "Đang xử lý..."
            : sent
              ? "Đặt lại mật khẩu"
              : "Gửi mã qua email"
        }
        disabled={
          busy ||
          !email.includes("@") ||
          (sent && (code.length !== 8 || password.length < 6))
        }
        onPress={() => void submit()}
      />
      {sent && (
        <AppButton
          title="Gửi lại mã"
          disabled={busy}
          onPress={() => {
            setSent(false);
            setCode("");
          }}
        />
      )}
      <AppButton title="Quay lại đăng nhập" disabled={busy} onPress={onClose} />
    </View>
  );
}
