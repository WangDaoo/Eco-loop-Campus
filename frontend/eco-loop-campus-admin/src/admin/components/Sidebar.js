import { NavLink } from "react-router-dom";
import { isIconComponent } from "../utils/icon";

const navGroups = [
  { label: "Vận hành", paths: ["/dashboard", "/scans", "/bins", "/operations", "/feedback", "/daily"] },
  { label: "Điểm & cộng đồng", paths: ["/users", "/ecopoints", "/catalog", "/integrity", "/engagement", "/moments", "/avatars"] },
  { label: "Dữ liệu", paths: ["/reports", "/backups"] },
  { label: "Hệ thống", paths: ["/model", "/ai-test"] },
];

const DEFAULT_HEALTH = { state: "checking", title: "Đang kiểm tra", detail: "" };

function groupItems(items) {
  const safeItems = Array.isArray(items) ? items : [];
  const groupedPaths = new Set(navGroups.flatMap(group => group.paths));
  const groups = navGroups.map(group => ({
    label: group.label,
    items: group.paths.map(path => safeItems.find(item => item.path === path)).filter(Boolean),
  }));
  // Trang mới chưa xếp nhóm vẫn phải có đường vào từ menu.
  groups.push({ label: "Khác", items: safeItems.filter(item => !groupedPaths.has(item.path)) });
  return groups.filter(group => group.items.length);
}

/** Ở màn hình hẹp menu là ngăn kéo; ở màn hình rộng nó là cột cố định nên không tự đóng. */
function isDrawerLayout() {
  return typeof window.matchMedia !== "function" || Boolean(window.matchMedia("(max-width: 980px)")?.matches);
}

export default function Sidebar({ items, open, onClose, health = DEFAULT_HEALTH }) {
  const groups = groupItems(items);
  const closeDrawer = () => {
    if (onClose && isDrawerLayout()) onClose();
  };

  return (
    <aside className={`eg-sidebar ${open ? "is-open" : ""}`}>
      <div className="eg-brand">
        <div className="eg-brand-mark"><img src={`${process.env.PUBLIC_URL || ""}/icon.svg`} alt="" /></div>
        <div>
          <strong>Eco-loop Campus</strong>
          <span>Campus Admin</span>
        </div>
      </div>

      <nav className="eg-nav" aria-label="Menu quản trị">
        {groups.map(group => (
          <section key={group.label} className="eg-nav-group" aria-label={group.label}>
            <span className="eg-nav-heading">{group.label}</span>
            {group.items.map(item => {
              const Icon = item.icon;
              return (
                <NavLink key={item.path} to={item.path} title={open ? item.label : undefined} className={({ isActive }) => `eg-nav-link ${isActive ? "active" : ""}`} onClick={closeDrawer}>
                  <span className="eg-nav-icon">{isIconComponent(Icon) && <Icon size={19} aria-hidden="true" />}</span>
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </section>
        ))}
      </nav>

      <div className={`eg-sidebar-footer is-${health.state}`}>
        <span>Tình trạng campus</span>
        <strong>{health.title}</strong>
        {health.detail && <small>{health.detail}</small>}
      </div>
    </aside>
  );
}
