import {
  BellSimple,
  CalendarCheck,
  ChartBar,
  ChatCircleText,
  Coins,
  Cpu,
  Database,
  Flask,
  HandHeart,
  House,
  Images,
  Recycle,
  Scan,
  ShieldCheck,
  Trash,
  UserCircle,
  UsersThree,
} from "@phosphor-icons/react";
import { HashRouter, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import { installVietnameseValidation } from "./utils/formValidation";
import AuthLayout from "./components/AuthLayout";
import Sidebar from "./components/Sidebar";
import Topbar from "./components/Topbar";
import AiTesterPage from "./pages/AiTesterPage";
import AvatarPresetsPage from "./pages/AvatarPresetsPage";
import BinsPage from "./pages/BinsPage";
import DashboardPage from "./pages/DashboardPage";
import EcoPointsPage from "./pages/EcoPointsPage";
import FeedbackPage from "./pages/FeedbackPage";
import LoginPage from "./pages/LoginPage";
import ModelSettingsPage from "./pages/ModelSettingsPage";
import ReportsPage from "./pages/ReportsPage";
import ScansPage from "./pages/ScansPage";
import UsersPage from "./pages/UsersPage";
import IntegrityPage from "./pages/IntegrityPage";
import OperationsPage from "./pages/OperationsPage";
import PartnerHandoverPage from "./pages/PartnerHandoverPage";
import CatalogPage from "./pages/CatalogPage";
import DailyToolsPage from "./pages/DailyToolsPage";
import BackupsPage from "./pages/BackupsPage";
import EngagementPage from "./pages/EngagementPage";
import MomentsPage from "./pages/MomentsPage";
import { AdminAuthProvider, useAdminAuth } from "./services/authContext";
import { useBackendHealth } from "./services/healthStore";

const navItems = [
  { path: "/dashboard", label: "Tổng quan", icon: House, element: <DashboardPage /> },
  { path: "/scans", label: "Lượt quét", icon: Scan, element: <ScansPage /> },
  { path: "/users", label: "Người dùng", icon: UsersThree, element: <UsersPage /> },
  { path: "/avatars", label: "Avatar", icon: UserCircle, element: <AvatarPresetsPage /> },
  { path: "/bins", label: "Thùng rác", icon: Trash, element: <BinsPage /> },
  { path: "/ecopoints", label: "Ecopoint", icon: Coins, element: <EcoPointsPage /> },
  { path: "/integrity", label: "Kiểm soát giao dịch", icon: ShieldCheck, element: <IntegrityPage /> },
  { path: "/operations", label: "Ca trực & thu gom", icon: CalendarCheck, element: <OperationsPage /> },
  { path: "/catalog", label: "Loại rác & nhiệm vụ", icon: Recycle, element: <CatalogPage /> },
  { path: "/daily", label: "Công cụ hằng ngày", icon: BellSimple, element: <DailyToolsPage /> },
  { path: "/backups", label: "Sao lưu", icon: Database, element: <BackupsPage /> },
  { path: "/engagement", label: "Tham gia & đo lường", icon: HandHeart, element: <EngagementPage /> },
  { path: "/moments", label: "Khoảnh khắc", icon: Images, element: <MomentsPage /> },
  { path: "/reports", label: "Báo cáo", icon: ChartBar, element: <ReportsPage /> },
  { path: "/feedback", label: "Phản hồi", icon: ChatCircleText, element: <FeedbackPage /> },
  { path: "/model", label: "Cài đặt model", icon: Cpu, element: <ModelSettingsPage /> },
  { path: "/ai-test", label: "Kiểm thử AI", icon: Flask, element: <AiTesterPage /> },
];

function AdminLayout() {
  const [sidebarToggled, setSidebarToggled] = useState(false);
  const health = useBackendHealth();

  return (
    <div className={`eg-shell ${sidebarToggled ? "is-sidebar-toggled" : ""}`}>
      <Sidebar items={navItems} open={sidebarToggled} onClose={() => setSidebarToggled(false)} health={health} />
      {sidebarToggled && <button type="button" className="eg-sidebar-backdrop" onClick={() => setSidebarToggled(false)} aria-label="Đóng menu" />}
      <main className="eg-main">
        <Topbar onToggleSidebar={() => setSidebarToggled(open => !open)} sidebarOpen={sidebarToggled} pages={navItems} health={health} />
        <div className="eg-content">
          <Routes>
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            {navItems.map(item => <Route key={item.path} path={item.path} element={item.element} />)}
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

function LoadingPage() {
  return (
    <AuthLayout backdropOnly>
      <section className="eg-login-card" aria-busy="true">
        <h1>Đang kiểm tra phiên đăng nhập</h1>
        <p>Đang xác thực tài khoản quản trị.</p>
      </section>
    </AuthLayout>
  );
}

function ForbiddenPage() {
  const navigate = useNavigate();
  const { logout } = useAdminAuth();
  const switchAccount = async () => {
    try {
      await logout();
    } catch (error) {
      // Vẫn đưa về trang đăng nhập khi máy chủ không nhận được yêu cầu đăng xuất.
    }
    navigate("/login", { replace: true });
  };

  return (
    <AuthLayout mood="sad">
      <section className="eg-login-card">
        <h1>Không có quyền truy cập</h1>
        <p>Tài khoản này không phải tài khoản quản trị. Hãy dùng tài khoản khác hoặc nhờ quản trị viên cấp quyền.</p>
        <button type="button" className="eg-secondary-btn" onClick={switchAccount}>Dùng tài khoản khác</button>
      </section>
    </AuthLayout>
  );
}

function ProtectedAdmin() {
  const { loading, user, isAdmin } = useAdminAuth();

  if (loading) return <LoadingPage />;
  if (!user) return <Navigate to="/login" replace />;
  if (!isAdmin) return <ForbiddenPage />;

  return <AdminLayout />;
}

export default function AdminApp() {
  useEffect(() => installVietnameseValidation(), []);
  return (
    <HashRouter>
      <AdminAuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/handover/:token" element={<PartnerHandoverPage />} />
          <Route path="/*" element={<ProtectedAdmin />} />
        </Routes>
      </AdminAuthProvider>
    </HashRouter>
  );
}
