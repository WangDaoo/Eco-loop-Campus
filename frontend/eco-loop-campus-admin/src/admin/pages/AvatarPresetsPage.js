import "../styles/avatars.css";
import { Plus } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import Modal from "../components/Modal";
import Toast from "../components/Toast";
import { deleteAvatarPreset, listAvatarPresets, saveAvatarPreset } from "../services/backendAvatarStore";

const initialForm = {
  key: "",
  label: "",
  imageUrl: "",
};

function AvatarPreview({ row, size = "md" }) {
  return (
    <span className={`eg-avatar-preset-preview is-${size}`}>
      {row.imageUrl ? <img src={row.imageUrl} alt="" /> : <span className="eg-avatar-face" />}
    </span>
  );
}

export default function AvatarPresetsPage() {
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(initialForm);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  const [selectedFile, setSelectedFile] = useState(null);
  const [editingKey, setEditingKey] = useState("");
  const [deletingKey, setDeletingKey] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(null);

  const showToast = (message, tone = "success") => {
    setToastTone(tone);
    setToast(message);
  };

  const mountedRef = useRef(true);
  const loadItems = useCallback(async () => {
    setLoading(true);
    const response = await listAvatarPresets();
    if (!mountedRef.current) return;
    setItems(response.data);
    setError(response.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    void loadItems();
    return () => {
      mountedRef.current = false;
    };
  }, [loadItems]);

  // Ảnh vừa chọn là blob tạm: giải phóng khi đổi ảnh khác hoặc đóng hộp thoại.
  useEffect(() => () => {
    if (form.imageUrl.startsWith("blob:")) URL.revokeObjectURL(form.imageUrl);
  }, [form.imageUrl]);

  const updateForm = updates => setForm(current => ({ ...current, ...updates }));

  const resetForm = () => {
    setForm(initialForm);
    setSelectedFile(null);
    setEditingKey("");
  };

  const openAddModal = () => {
    resetForm();
    setModalOpen(true);
  };

  const openEditForm = row => {
    setEditingKey(row.key);
    setSelectedFile(null);
    setForm({
      key: row.key || "",
      label: row.label || "",
      imageUrl: row.imageUrl || "",
    });
    setModalOpen(true);
  };

  const closeModal = () => {
    setModalOpen(false);
    resetForm();
  };

  const handleFile = event => {
    const file = event.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    updateForm({ imageUrl: URL.createObjectURL(file) });
  };

  const submitForm = async event => {
    event.preventDefault();
    if (!form.label.trim()) {
      showToast("Nhập tên avatar trước khi lưu", "danger");
      return;
    }
    if (!form.key.trim()) {
      showToast("Nhập mã avatar trước khi lưu", "danger");
      return;
    }
    if (!selectedFile) {
      showToast(editingKey ? "Chọn ảnh mới trước khi lưu" : "Chọn ảnh trước khi lưu", "danger");
      return;
    }
    setSaving(true);
    const response = await saveAvatarPreset({ key: form.key, label: form.label, file: selectedFile });
    setSaving(false);
    if (!response.data) {
      showToast(response.error?.message || "Chưa lưu được avatar lên máy chủ", "danger");
      return;
    }
    setItems(current => [response.data, ...current.filter(item => item.key !== response.data.key)].sort((a, b) => a.label.localeCompare(b.label, "vi")));
    setModalOpen(false);
    resetForm();
    showToast(editingKey ? "Đã cập nhật ảnh avatar" : "Đã lưu avatar");
  };

  const confirmAndDelete = row => {
    if (!row?.key) return;
    setConfirmDelete(row);
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    const row = confirmDelete;
    setConfirmDelete(null);
    setDeletingKey(row.key);
    const response = await deleteAvatarPreset(row.key);
    setDeletingKey("");
    if (response.error) {
      showToast(response.error.message || "Chưa xóa được avatar", "danger");
      return;
    }
    setItems(current => current.filter(item => item.key !== row.key));
    if (editingKey === row.key) {
      resetForm();
      setModalOpen(false);
    }
    showToast("Đã xóa avatar");
  };

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Avatar</h1>
          <p>Ảnh đại diện để sinh viên và tình nguyện viên chọn trong ứng dụng.</p>
        </div>
        <div className="eg-button-row">
          <button type="button" className="eg-primary-btn" onClick={openAddModal}>
            <Plus size={16} aria-hidden="true" />
            Thêm avatar
          </button>
        </div>
      </div>

      {loading && items.length === 0 && <section className="eg-card eg-state-card">Đang tải avatar...</section>}
      {error && !loading && (
        <div role="alert" className="eg-alert has-action">
          <span>Không tải được danh sách avatar. Kiểm tra kết nối với máy chủ.</span>
          <button type="button" className="eg-small-btn" onClick={() => void loadItems()}>Thử lại</button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <section className="eg-card">
          <div className="eg-empty">
            <strong>Chưa có avatar nào</strong>
            <span>Bấm "Thêm avatar" để tải ảnh đại diện đầu tiên lên hệ thống.</span>
          </div>
        </section>
      )}

      {items.length > 0 && (
        <section className="eg-card">
          <div className="eg-card-head compact">
            <h2>Danh sách avatar</h2>
            <span className="eg-cell-sub">{items.length} ảnh</span>
          </div>
          <div className="eg-avatar-grid">
            {items.map(row => (
              <div key={row.key} className="eg-avatar-cell">
                <AvatarPreview row={row} size="lg" />
                <span className="eg-avatar-cell-name" title={`Mã: ${row.key}`}>{row.label}</span>
                <div className="eg-avatar-cell-actions">
                  <button
                    type="button"
                    className="eg-small-btn"
                    onClick={() => openEditForm(row)}
                    aria-label={`Sửa ảnh ${row.label}`}
                  >
                    Sửa ảnh
                  </button>
                  <button
                    type="button"
                    className="eg-small-btn danger"
                    onClick={() => confirmAndDelete(row)}
                    disabled={deletingKey === row.key}
                    aria-label={`Xóa ${row.label}`}
                  >
                    {deletingKey === row.key ? "Đang xóa..." : "Xóa"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Modal thêm / sửa avatar */}
      <Modal
        open={modalOpen}
        title={editingKey ? "Sửa ảnh avatar" : "Thêm avatar"}
        onClose={closeModal}
      >
        <form className="eg-form is-single" onSubmit={submitForm}>
          <div className="eg-avatar-form-preview">
            <AvatarPreview row={form} size="lg" />
          </div>
          <label>
            Mã avatar (không đổi được sau khi lưu)
            <input
              required
              value={form.key}
              onChange={event => updateForm({ key: event.target.value })}
              placeholder="mam-xanh"
              disabled={Boolean(editingKey)}
            />
          </label>
          <label>
            Tên avatar
            <input
              required
              value={form.label}
              onChange={event => updateForm({ label: event.target.value })}
              placeholder="Mầm xanh"
            />
          </label>
          <label className="eg-dropzone">
            <strong>{selectedFile ? selectedFile.name : editingKey ? "Chọn ảnh mới" : "Chọn ảnh"}</strong>
            <span>{selectedFile ? "Bấm để đổi ảnh khác" : "Bấm để chọn hoặc kéo ảnh vào đây"}</span>
            <input
              type="file"
              accept="image/*"
              aria-label={editingKey ? "Ảnh mới" : "Ảnh"}
              onChange={handleFile}
              disabled={saving}
            />
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={closeModal} disabled={saving}>
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={saving}>
              {saving ? "Đang lưu..." : editingKey ? "Cập nhật ảnh" : "Lưu avatar"}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(confirmDelete)} title="Xóa avatar" onClose={() => setConfirmDelete(null)}>
        <div className="eg-form is-single">
          <p>
            Xóa <strong>{confirmDelete?.label || confirmDelete?.key}</strong>? Người đang dùng ảnh này sẽ mất ảnh đại diện
            và phải chọn ảnh khác. Không thể hoàn tác.
          </p>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => setConfirmDelete(null)}>Hủy</button>
            <button type="button" className="eg-danger-btn" onClick={executeDelete}>Xóa avatar</button>
          </div>
        </div>
      </Modal>

      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
