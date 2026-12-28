import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, EyeSlash } from "@phosphor-icons/react";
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
  const [toast, setToast] = useState({ message: "", tone: "success" });
  const [mode, setMode] = useState("login");
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [focusedField, setFocusedField] = useState("");
  const [reaction, setReaction] = useState("");
  const reactionTimer = useRef(0);

  useEffect(() => () => window.clearTimeout(reactionTimer.current), []);

  // Linh vật buồn hoặc mừng một lúc rồi quay lại theo ô đang nhập.
  const react = next => {
    window.clearTimeout(reactionTimer.current);
    setReaction(next);
    reactionTimer.current = window.setTimeout(() => setReaction(""), 2200);
  };

  const fail = message => {
    setToast({ message, tone: "danger" });
    react("sad");
  };

  const submitRecovery = async event => {
    event.preventDefault();
    setLoading(true);
    try {
      if (mode === "recovery") {
        const result = await requestPasswordRecovery(email.trim());
        setToast({ message: result.message, tone: "success" });
        setMode("reset");
      } else {
        await resetPassword(email.trim(), code.trim(), password);
        setPassword("");
        setCode("");
        setMode("login");
        setToast({ message: "Đã đặt lại mật khẩu. Hãy đăng nhập bằng mật khẩu mới.", tone: "success" });
        react("happy");
      }
    } catch (error) {
      fail(`Không khôi phục được mật khẩu. ${error.message}`);
    } finally {
      setLoading(false);
    }
  };

  const submitLogin = async event => {
    event.preventDefault();
    const normalizedEmail = email.trim();
    const normalizedPassword = password;
    if (!normalizedEmail || !normalizedPassword) {
      fail("Không đăng nhập được: Nhập email và mật khẩu.");
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      fail("Không đăng nhập được: Email không hợp lệ.");
      return;
    }
    setLoading(true);
    try {
      const authData = await signInAdmin(normalizedEmail, normalizedPassword);
      const authUser = authData?.user || authData?.session?.user || null;
      const authState = await applyAuthUser(authUser);
      if (!authState.profile) throw new Error(authState.error?.message || "Tài khoản chưa có quyền admin hoặc đang bị khóa.");
      react("happy");
      navigate("/dashboard", { replace: true });
    } catch (error) {
      const message = error?.message || "Kiểm tra lại email, mật khẩu hoặc kết nối máy chủ.";
      fail(`Không đăng nhập được: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const copy = MODE_COPY[mode];

  const watching = field => ({
    onFocus: () => setFocusedField(field),
    onBlur: () => setFocusedField(current => (current === field ? "" : current)),
  });

  const focusMood = { password: showPassword ? "peeking" : "hiding", email: "looking", code: "looking" }[focusedField];
  const mood = reaction || focusMood || "idle";

  return (
    <AuthLayout mood={mood}>
      <form className="eg-login-card" onSubmit={mode === "login" ? submitLogin : submitRecovery}>
        <h1>{copy.title}</h1>
        <p>{copy.intro}</p>
        <label>
          Email
          <input
            type="email"
            required
            value={email}
            onChange={event => setEmail(event.target.value)}
            autoComplete="email"
            {...watching("email")}
          />
        </label>
        {mode === "reset" && (
          <label>
            Mã khôi phục
            <input
              required
              value={code}
              onChange={event => setCode(event.target.value)}
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={8}
              {...watching("code")}
            />
          </label>
        )}
        {mode !== "recovery" && (
          <label>
            {mode === "reset" ? "Mật khẩu mới" : "Mật khẩu"}
            <div className="eg-pw-wrapper">
              <input
                type={showPassword ? "text" : "password"}
                required
                minLength={mode === "reset" ? 6 : undefined}
                value={password}
                onChange={event => setPassword(event.target.value)}
                autoComplete={mode === "reset" ? "new-password" : "current-password"}
                {...watching("password")}
              />
              <button
                type="button"
                className="eg-pw-toggle"
                aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
                // Giữ con trỏ trong ô mật khẩu khi bấm bằng chuột.
                onMouseDown={event => event.preventDefault()}
                onClick={() => setShowPassword(shown => !shown)}
              >
                {showPassword ? <EyeSlash size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>
        )}
        <button type="submit" className="eg-primary-btn" disabled={loading}>
          {loading ? "Đang xử lý..." : copy.submit}
        </button>
        <div className="eg-login-links">
          <button
            type="button"
            className="eg-link-btn"
            disabled={loading}
            onClick={() => { setMode(mode === "login" ? "recovery" : "login"); setPassword(""); setShowPassword(false); setFocusedField(""); }}
          >
            {mode === "login" ? "Quên mật khẩu" : "Quay lại đăng nhập"}
          </button>
          {mode === "reset" && (
            <button type="button" className="eg-link-btn" disabled={loading} onClick={() => setMode("recovery")}>
              Gửi lại mã khôi phục
            </button>
          )}
        </div>
      </form>
      <Toast message={toast.message} tone={toast.tone} onClose={() => setToast({ message: "", tone: "success" })} />
    </AuthLayout>
  );
}
