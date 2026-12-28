import { useEffect, useMemo, useState } from "react";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import UserAvatar from "../components/UserAvatar";
import useQueryText from "../hooks/useQueryText";
import { useAdminAuth } from "../services/authContext";
import { listUsers, removeUserPhoto, saveUser, updateUserStatus } from "../services/supabaseStore";
import "../styles/users.css";

const ROLE_OPTIONS = [
  { value: "student", label: "Sinh viên", prefix: "SV", aliases: ["student", "sinh viên", "sinh vien"] },
  { value: "teacher", label: "Giáo viên", prefix: "GV", aliases: ["teacher", "giáo viên", "giao vien"] },
  { value: "volunteer", label: "Tình nguyện viên", prefix: "TN", aliases: ["volunteer", "tình nguyện viên", "tinh nguyen vien"] },
  { value: "admin", label: "Admin", prefix: "AD", aliases: ["admin", "quản trị", "quan tri"] },
];

const emptyForm = { name: "", email: "", role: "student", group: "Khoa Công nghệ thông tin" };

function roleCode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return ROLE_OPTIONS.find(option => option.aliases.includes(normalized))?.value || normalized;
}

function roleLabel(value) {
  const code = roleCode(value);
  return ROLE_OPTIONS.find(option => option.value === code)?.label || value || "Không rõ";
}

function pointValue(value) {
  const points = Number(value);
  return Number.isFinite(points) ? points : 0;
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

function statusCode(value) {
  const normalized = String(value || "active").trim().toLowerCase();
  return ["active", "locked", "pending", "rejected"].includes(normalized) ? normalized : "active";
}

function groupLabel(value) {
  return String(value || "").trim();
}

function groupCode(value) {
  return groupLabel(value).toLocaleLowerCase("vi-VN");
}

// Máy chủ yêu cầu lý do gỡ ảnh dài ít nhất chừng này ký tự.
const MIN_REMOVE_REASON = 3;

// Ảnh cá nhân: avatar_key rỗng và url trỏ vào thư mục profile-photos.
function isOwnPhoto(user) {
  return !user.avatarKey && String(user.avatarUrl || "").includes("/uploads/profile-photos/");
}

export default function UsersPage() {
  const { profile: signedInUser } = useAdminAuth();
  const [users, setUsers] = useState([]);
  const [query, setQuery] = useQueryText("q");
  const [role, setRole] = useState("all");
  const [status, setStatus] = useState("all");
  const [groupFilter, setGroupFilter] = useState("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  // Xác nhận khóa / mở khóa tài khoản
  const [confirmLock, setConfirmLock] = useState(null);
  // Xem ảnh phóng to
  const [viewPhoto, setViewPhoto] = useState(null);
  // Gỡ ảnh cá nhân: { user, reason, busy }
  const [removePhotoModal, setRemovePhotoModal] = useState(null);

  const showToast = (message, tone = "success") => {
    setToastTone(tone);
    setToast(message);
  };

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      const response = await listUsers();
      if (!active) return;
      setUsers(response.data);
      setError(response.error);
      setLoading(false);
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const groupOptions = useMemo(() => Array.from(new Map(users
    .map(user => groupLabel(user.group))
    .filter(Boolean)
    .map(group => [groupCode(group), group])).values()).sort((a, b) => a.localeCompare(b, "vi-VN")), [users]);

  const filteredUsers = useMemo(() => users.filter(user => {
    const normalizedQuery = query.trim().toLowerCase();
    const matchesQuery = `${user.id} ${user.studentCode || ""} ${user.name} ${user.email} ${user.group} ${user.phoneNumber || ""}`.toLowerCase().includes(normalizedQuery);
    const matchesRole = role === "all" || roleCode(user.role) === role;
    const matchesStatus = status === "all" || statusCode(user.status) === status;
    const matchesGroup = groupFilter === "all" || groupCode(user.group) === groupCode(groupFilter);
    return matchesQuery && matchesRole && matchesStatus && matchesGroup;
  }), [groupFilter, query, role, status, users]);

  const openEditModal = user => {
    setEditingUser(user);
    setForm({
      name: user.name || "",
      email: user.email || "",
      role: roleCode(user.role) || "student",
      group: user.group || "",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    setEditingUser(null);
    setForm(emptyForm);
  };

  const changeUserStatus = async (user, nextStatus, message = "Đã cập nhật trạng thái người dùng") => {
    const response = await updateUserStatus(user, nextStatus);
    setError(response.error);
    if (response.error || !response.data) {
      showToast(`Không cập nhật được người dùng: ${response.error?.message || "Backend không trả dữ liệu"}`, "danger");
      return;
    }
    setUsers(current => current.map(item => item.id === user.id ? response.data : item));
    showToast(message);
  };

  const lockUser = async user => {
    const nextStatus = statusCode(user.status) === "locked" ? "active" : "locked";
    await changeUserStatus(user, nextStatus);
  };

  const approveUser = async user => {
    await changeUserStatus(user, "active", "Đã duyệt tài khoản tình nguyện viên");
  };

  const rejectUser = async user => {
    await changeUserStatus(user, "rejected", "Đã từ chối yêu cầu cấp quyền");
  };

  // Hiển thị hộp thoại xác nhận trước khi khóa/mở khóa
  const handleLockClick = user => {
    const current = statusCode(user.status);
    setConfirmLock({ user, action: current === "locked" ? "unlock" : "lock" });
  };

  const confirmLockAction = async () => {
    if (!confirmLock) return;
    const { user } = confirmLock;
    setConfirmLock(null);
    await lockUser(user);
  };

  const saveUserForm = async event => {
    event.preventDefault();
    const normalizedForm = {
      ...form,
      name: form.name.trim(),
      email: form.email.trim(),
      group: form.group.trim(),
    };
    if (!normalizedForm.name || !normalizedForm.email) {
      showToast("Nhập họ tên và email trước khi lưu", "danger");
      return;
    }
    if (!isValidEmail(normalizedForm.email)) {
      showToast("Email không hợp lệ", "danger");
      return;
    }
    if (users.some(user => user.id !== editingUser?.id && (user.email || "").trim().toLowerCase() === normalizedForm.email.toLowerCase())) {
      showToast("Email đã tồn tại trong danh sách người dùng", "danger");
      return;
    }
    if (!editingUser) {
      showToast("Không tạo hồ sơ thủ công trên web. Người dùng cần đăng ký trong app hoặc được tạo qua backend Auth.", "danger");
      return;
    }
    const nextUser = {
      ...editingUser,
      ...normalizedForm,
      id: editingUser.id,
      points: pointValue(editingUser.points),
      status: statusCode(editingUser.status),
    };
    const response = await saveUser(nextUser);
    setError(response.error);
    if (response.error || !response.data) {
      showToast(`Không cập nhật được người dùng: ${response.error?.message || "Backend không trả dữ liệu"}`, "danger");
      return;
    }
    const savedUser = {
      ...editingUser,
      ...response.data,
      points: pointValue(editingUser.points),
      status: statusCode(editingUser.status),
    };
    setUsers(current => current.map(user => user.id === savedUser.id ? savedUser : user));
    closeModal();
    showToast("Đã cập nhật người dùng");
  };

  const confirmRemovePhoto = async () => {
    if (!removePhotoModal) return;
    const { user, reason } = removePhotoModal;
    setRemovePhotoModal(current => ({ ...current, busy: true }));
    const response = await removeUserPhoto(user.id, reason);
    if (response.error || !response.data) {
      setRemovePhotoModal(current => ({ ...current, busy: false }));
      showToast(`Không gỡ được ảnh: ${response.error?.message || "Backend không trả dữ liệu"}`, "danger");
      return;
    }
    setUsers(current => current.map(item => item.id === user.id ? response.data : item));
    setRemovePhotoModal(null);
    showToast("Đã gỡ ảnh. Người dùng sẽ nhận thông báo kèm lý do.");
  };

  const columns = [
    {
      key: "name",
      label: "Người dùng",
      render: row => (
        <div className="eg-user-cell">
          <UserAvatar
            name={row.name}
            url={row.avatarUrl || ""}
            size={32}
            onClick={isOwnPhoto(row) ? () => setViewPhoto(row) : undefined}
            title={isOwnPhoto(row) ? "Xem ảnh" : undefined}
          />
          <div>
            <strong>{row.name}</strong>{row.id === signedInUser?.id && <span className="eg-cell-note"> (bạn)</span>}
            <span className="eg-cell-sub">{row.email}</span>
          </div>
        </div>
      ),
    },
    { key: "studentCode", label: "Mã sinh viên", render: row => row.studentCode || "—" },
    { key: "role", label: "Vai trò", className: "is-nowrap", render: row => roleLabel(row.role) },
    { key: "group", label: "Khoa", className: "eg-user-faculty", render: row => groupLabel(row.group) || "Không rõ" },
    { key: "phoneNumber", label: "Số điện thoại", render: row => row.phoneNumber || "—" },
    { key: "points", label: "Điểm", render: row => <strong>{pointValue(row.points)}</strong>, className: "is-right" },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={statusCode(row.status)} /> },
    {
      key: "action",
      label: "Thao tác",
      render: row => {
        const currentStatus = statusCode(row.status);
        if (currentStatus === "pending") {
          return (
            <div className="eg-table-actions">
              <button type="button" className="eg-small-btn success" onClick={() => approveUser(row)}>Duyệt</button>
              <button type="button" className="eg-small-btn danger" onClick={() => rejectUser(row)}>Từ chối</button>
            </div>
          );
        }
        return (
          <div className="eg-table-actions eg-user-actions">
            <button type="button" className="eg-small-btn" aria-label={`Sửa ${row.id}`} onClick={() => openEditModal(row)}>Sửa</button>
            {currentStatus === "rejected" && <button type="button" className="eg-small-btn success" onClick={() => approveUser(row)}>Duyệt lại</button>}
            {row.id !== signedInUser?.id && (
              <button type="button" className={currentStatus === "locked" ? "eg-small-btn success" : "eg-small-btn danger"} onClick={() => handleLockClick(row)}>
                {currentStatus === "locked" ? "Mở khóa" : "Khóa"}
              </button>
            )}
            {isOwnPhoto(row) && (
              <button type="button" className="eg-small-btn danger" onClick={() => setRemovePhotoModal({ user: row, reason: "", busy: false })}>Gỡ ảnh</button>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Người dùng / Khoa</h1>
        </div>
      </div>

      {error && !loading && <section className="eg-alert">Không tải được danh sách người dùng. Kiểm tra kết nối và thử lại.</section>}

      <section className="eg-card">
        <div className="eg-filter-row">
          <label className="is-search">
            Tìm kiếm
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Mã sinh viên, tên, email, số điện thoại" />
          </label>
          <label>
            Vai trò
            <select value={role} onChange={event => setRole(event.target.value)}>
              <option value="all">Tất cả</option>
              {ROLE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label>
            Trạng thái
            <select value={status} onChange={event => setStatus(event.target.value)}>
              <option value="all">Tất cả</option>
              <option value="active">Đang hoạt động</option>
              <option value="pending">Chờ duyệt</option>
              <option value="rejected">Từ chối</option>
              <option value="locked">Đã khóa</option>
            </select>
          </label>
          <label>
            Khoa
            <select value={groupFilter} onChange={event => setGroupFilter(event.target.value)}>
              <option value="all">Tất cả</option>
              {groupOptions.map(group => <option key={group} value={group}>{group}</option>)}
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={filteredUsers} emptyText="Chưa có người dùng." loading={loading} />
      </section>

      {/* Modal sửa thông tin người dùng */}
      <Modal open={modalOpen} title="Sửa người dùng" onClose={closeModal}>
        <form className="eg-form is-single" onSubmit={saveUserForm}>
          <label>Họ tên<input required value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} /></label>
          <label>Email<input required type="email" value={form.email} onChange={event => setForm({ ...form, email: event.target.value })} /></label>
          <label>Vai trò<select value={form.role} disabled={Boolean(editingUser) && editingUser.id === signedInUser?.id} onChange={event => setForm({ ...form, role: event.target.value })}>{ROLE_OPTIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label>Khoa<input value={form.group} onChange={event => setForm({ ...form, group: event.target.value })} /></label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={closeModal}>Hủy</button>
            <button type="submit" className="eg-primary-btn">Lưu thay đổi</button>
          </div>
        </form>
      </Modal>

      {/* Hộp thoại xác nhận khóa / mở khóa */}
      <Modal
        open={Boolean(confirmLock)}
        title={confirmLock?.action === "lock" ? "Khóa tài khoản" : "Mở khóa tài khoản"}
        onClose={() => setConfirmLock(null)}
      >
        {confirmLock && (
          <div className="eg-form is-single">
            <p>
              {confirmLock.action === "lock"
                ? `Khóa tài khoản của "${confirmLock.user.name}"? Người dùng sẽ không đăng nhập được cho đến khi mở khóa.`
                : `Mở khóa tài khoản của "${confirmLock.user.name}"? Người dùng sẽ đăng nhập được lại bình thường.`}
            </p>
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" onClick={() => setConfirmLock(null)}>Hủy</button>
              <button
                type="button"
                className={confirmLock.action === "lock" ? "eg-danger-btn" : "eg-primary-btn"}
                onClick={confirmLockAction}
              >
                {confirmLock.action === "lock" ? "Khóa tài khoản" : "Mở khóa"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Xem ảnh cá nhân phóng to */}
      <Modal
        open={Boolean(viewPhoto)}
        title={viewPhoto ? `Ảnh của ${viewPhoto.name}` : "Ảnh cá nhân"}
        onClose={() => setViewPhoto(null)}
      >
        {viewPhoto && (
          <div>
            <img className="eg-user-photo-large" src={viewPhoto.avatarUrl} alt={`Ảnh của ${viewPhoto.name}`} />
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" onClick={() => setViewPhoto(null)}>Đóng</button>
              <button
                type="button"
                className="eg-danger-btn"
                onClick={() => { setViewPhoto(null); setRemovePhotoModal({ user: viewPhoto, reason: "", busy: false }); }}
              >
                Gỡ ảnh…
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Hộp thoại gỡ ảnh cá nhân */}
      <Modal
        open={Boolean(removePhotoModal)}
        title="Gỡ ảnh cá nhân"
        onClose={() => !removePhotoModal?.busy && setRemovePhotoModal(null)}
      >
        {removePhotoModal && (
          <div className="eg-form is-single">
            <p className="eg-remove-photo-warn">
              Ảnh bị xóa hẳn, người dùng nhận thông báo kèm lý do.
            </p>
            <label>
              Lý do gỡ ảnh
              <textarea
                required
                rows={3}
                minLength={MIN_REMOVE_REASON}
                maxLength={500}
                value={removePhotoModal.reason}
                disabled={removePhotoModal.busy}
                onChange={event => setRemovePhotoModal(current => ({ ...current, reason: event.target.value }))}
                placeholder="Ví dụ: Ảnh không phù hợp với quy định cộng đồng"
              />
            </label>
            <div className="eg-form-actions">
              <button
                type="button"
                className="eg-secondary-btn"
                disabled={removePhotoModal.busy}
                onClick={() => setRemovePhotoModal(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="eg-danger-btn"
                disabled={removePhotoModal.busy || removePhotoModal.reason.trim().length < MIN_REMOVE_REASON}
                onClick={confirmRemovePhoto}
              >
                {removePhotoModal.busy ? "Đang xóa…" : "Xóa ảnh"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
