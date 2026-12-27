import { useState } from "react";
import { useNavigate } from "react-router-dom";
import AuthLayout from "../components/AuthLayout";
import Toast from "../components/Toast";
import { useAdminAuth } from "../services/authContext";
import { signInAdmin, requestPasswordRecovery, resetPassword } from "../services/supabaseStore";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const MODE_COPY = {
  login: { title: "Đăng nhập quản trị", intro: "Dùng email và mật khẩu của tài khoản quản trị.", submit: "Đăng nhập" },
  recovery: { title: "Khôi phục mật khẩu", intro: "Nhập email tài khoản. Hệ thống sẽ gửi mã khôi phục qua email.", submit: "Gửi mã qua email" },
  reset: { title: "Khôi phục mật khẩu", intro: "Nhập mã trong email và đặt mật khẩu mới.", submit: "Đặt lại mật khẩu" },
};

export default function LoginPage() {
  const navigate = useNavigate();
  const { applyAuthUser } = useAdminAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [mode, setMode] = useState("login");
  const [code, setCode] = useState("");

  const submitRecovery = async event => {
    event.preventDefault();
    setLoading(true);
    try {
      if (mode === "recovery") {
        const result = await requestPasswordRecovery(email.trim());
        setToast(result.message);
        setMode("reset");
      } else {
        await resetPassword(email.trim(), code.trim(), password);
        setPassword("");
        setCode("");
        setMode("login");
        setToast("Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.");
      }
    } catch (error) {
      setToast(`Không khôi phục được mật khẩu. ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const submitLogin = async event => {
    event.preventDefault();
    const normalizedEmail = email.trim();
    const normalizedPassword = password;
    if (!normalizedEmail || !normalizedPassword) {
      setToast("Không đăng nhập được: Nhập email và mật khẩu.");
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setToast("Không đăng nhập được: Email không hợp lệ.");
      return;
    }
    setLoading(true);
    try {
      const authData = await signInAdmin(normalizedEmail, normalizedPassword);
      const authUser = authData?.user || authData?.session?.user || null;
      const authState = await applyAuthUser(authUser);
      if (!authState.profile) throw new Error(authState.error?.message || "Tài khoản chưa có quyền admin hoặc đang bị khóa.");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      const message = error?.message || "Kiểm tra lại email, mật khẩu hoặc kết nối máy chủ.";
      setToast(`Không đăng nhập được: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const copy = MODE_COPY[mode];

  return (
    <AuthLayout>
      <form className="eg-login-card" onSubmit={mode === "login" ? submitLogin : submitRecovery}>
        <h1>{copy.title}</h1>
        <p>{copy.intro}</p>
        <label>Email<input type="email" required value={email} onChange={event => setEmail(event.target.value)} autoComplete="email" /></label>
        {mode === "reset" && <label>Mã khôi phục<input required value={code} onChange={event => setCode(event.target.value)} autoComplete="one-time-code" inputMode="numeric" maxLength={8} /></label>}
        {mode !== "recovery" && <label>{mode === "reset" ? "Mật khẩu mới" : "Mật khẩu"}<input type="password" required minLength={mode === "reset" ? 6 : undefined} value={password} onChange={event => setPassword(event.target.value)} autoComplete={mode === "reset" ? "new-password" : "current-password"} /></label>}
        <button type="submit" className="eg-primary-btn" disabled={loading}>{loading ? "Đang xử lý..." : copy.submit}</button>
        <div className="eg-login-links">
          <button type="button" className="eg-link-btn" disabled={loading} onClick={() => { setMode(mode === "login" ? "recovery" : "login"); setPassword(""); }}>{mode === "login" ? "Quên mật khẩu" : "Quay lại đăng nhập"}</button>
          {mode === "reset" && <button type="button" className="eg-link-btn" disabled={loading} onClick={() => setMode("recovery")}>Gửi lại mã khôi phục</button>}
        </div>
      </form>
      <Toast message={toast} tone={toast.includes("Không") ? "danger" : "success"} onClose={() => setToast("")} />
    </AuthLayout>
  );
}
