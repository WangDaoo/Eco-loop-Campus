import { Bell, CheckCircle, CircleNotch, List, SignOut, WarningCircle } from "@phosphor-icons/react";
import { useNavigate } from "react-router-dom";
import { useAdminAuth } from "../services/authContext";
import { initialsOf } from "../utils/text";
import CommandSearch from "./CommandSearch";

const CONNECTION = {
  ok: { label: "Trực tuyến", icon: CheckCircle, className: "" },
  error: { label: "Mất kết nối", icon: WarningCircle, className: "is-error" },
  checking: { label: "Đang kết nối", icon: CircleNotch, className: "is-checking" },
};

export default function Topbar({ onToggleSidebar, sidebarOpen, pages, health }) {
  const navigate = useNavigate();
  const { profile, logout: logoutSession } = useAdminAuth();
  const today = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date());
  const connection = CONNECTION[health?.state] || CONNECTION.checking;
  const ConnectionIcon = connection.icon;
  const profileName = profile?.name || "Admin";

  const logout = async () => {
    try {
      await logoutSession();
    } catch (error) {
      // Vẫn rời trang quản trị ngay cả khi máy chủ không nhận được yêu cầu đăng xuất.
    }
    navigate("/login", { replace: true });
  };

  return (
    <header className="eg-topbar">
      <button type="button" className="eg-icon-btn eg-menu-btn" onClick={onToggleSidebar} aria-label="Mở menu" aria-expanded={sidebarOpen}>
        <List size={20} />
      </button>
      <CommandSearch pages={pages} />
      <div className="eg-top-actions">
        <span className={`eg-live-pill ${connection.className}`} title={health?.detail || undefined}>
          <ConnectionIcon size={16} weight="fill" aria-hidden="true" /> {connection.label}
        </span>
        <span className="eg-date">{today}</span>
        <button type="button" className="eg-icon-btn" aria-label="Thông báo" title="Thông báo" onClick={() => navigate("/daily")}>
          <Bell size={19} />
        </button>
        <div className="eg-profile">
          <span className="eg-profile-initials" aria-hidden="true">{initialsOf(profileName)}</span>
          <div>
            <strong>{profileName}</strong>
            <small>Quản trị viên</small>
          </div>
        </div>
        <button type="button" className="eg-icon-btn" aria-label="Đăng xuất" title="Đăng xuất" onClick={logout}>
          <SignOut size={19} />
        </button>
      </div>
    </header>
  );
}
