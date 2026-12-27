import "../styles/backups.css";
import { ArrowCounterClockwise, Clock, Database, DownloadSimple, HardDrive, Plus, ShieldCheck } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import Modal from "../components/Modal";
import Toast from "../components/Toast";
import {
  downloadSystemBackup,
  requestBackend,
} from "../services/supabaseStore";

const ERROR_MESSAGES = {
  POSTGRES_BACKUP_BINARY_MISSING:
    "Máy chủ chưa cài đặt công cụ sao lưu. Liên hệ quản trị hệ thống để cài đặt.",
  PG_DUMP_FAILED:
    "Không tạo được bản sao lưu. Kiểm tra công cụ sao lưu và quyền truy cập cơ sở dữ liệu.",
  BACKUP_ALREADY_RUNNING_OR_UPLOAD_BUSY:
    "Đang có tác vụ sao lưu hoặc tải ảnh khác chạy. Hãy thử lại sau ít phút.",
  BACKUP_CHECKSUM_MISMATCH:
    "Tổng kiểm tra không khớp. Bản sao này có thể bị hỏng, không nên dùng để phục hồi.",
};

function formatSize(bytes) {
  if (!bytes) return "—";
  const mb = bytes / 1024 / 1024;
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  const kb = bytes / 1024;
  return `${kb.toFixed(0)} KB`;
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function resolveError(message) {
  return ERROR_MESSAGES[message] || message;
}

export default function BackupsPage() {
  const [data, setData] = useState({ data: [], intervalHours: 0 });
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [pageError, setPageError] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modal xác nhận tạo bản sao
  const [createOpen, setCreateOpen] = useState(false);

  // Modal xác nhận kiểm tra checksum
  const [verifyTarget, setVerifyTarget] = useState(null);

  async function fetchList() {
    try {
      const r = await requestBackend("/api/admin/backups");
      setData(r);
      setPageError(null);
    } catch (e) {
      setPageError(resolveError(e.message));
    }
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    requestBackend("/api/admin/backups")
      .then((r) => {
        if (active) {
          setData(r);
          setPageError(null);
        }
      })
      .catch((e) => {
        if (active) setPageError(resolveError(e.message));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const createBackup = async () => {
    setCreateOpen(false);
    setBusy(true);
    setPageError(null);
    try {
      await requestBackend("/api/admin/backups", { method: "POST" });
      await fetchList();
      setToast({ message: "Đã tạo và kiểm tra bản sao lưu thành công.", tone: "success" });
    } catch (e) {
      setPageError(resolveError(e.message));
    } finally {
      setBusy(false);
    }
  };

  const verifyBackup = async (backup) => {
    setVerifyTarget(null);
    setBusy(true);
    setPageError(null);
    try {
      const result = await requestBackend(
        `/api/admin/backups/${encodeURIComponent(backup.name)}/verify`,
        { method: "POST" },
      );
      setToast({ message: `Bản sao còn nguyên vẹn, gồm ${result.data.fileCount} tệp.`, tone: "success" });
    } catch (e) {
      setPageError(resolveError(e.message));
    } finally {
      setBusy(false);
    }
  };

  const downloadBackup = async (backup) => {
    setBusy(true);
    setPageError(null);
    try {
      const result = await downloadSystemBackup(backup.name);
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = backup.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setToast({ message: "Đã tải bản sao lưu về máy.", tone: "success" });
    } catch (e) {
      setPageError(resolveError(e.message));
    } finally {
      setBusy(false);
    }
  };

  const reloadList = async () => {
    setBusy(true);
    await fetchList();
    setBusy(false);
  };

  const intervalHours = data.intervalHours || 0;
  const backups = Array.isArray(data.data) ? data.data : [];

  return (
    <div className="eg-page">
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

      <div className="eg-page-title">
        <div>
          <h1>Sao lưu hệ thống</h1>
          <p>Bản sao gồm cơ sở dữ liệu và ảnh tải lên. Mỗi bản sao được đối chiếu mã SHA-256 để phát hiện tệp hỏng.</p>
        </div>
        <div className="eg-button-row">
          <button type="button" className="eg-secondary-btn" onClick={reloadList} disabled={busy || loading}>
            <ArrowCounterClockwise size={18} aria-hidden="true" /> Tải lại
          </button>
          <button type="button" className="eg-primary-btn" onClick={() => setCreateOpen(true)} disabled={busy || loading}>
            <Plus size={18} aria-hidden="true" /> Tạo bản sao ngay
          </button>
        </div>
      </div>

      {pageError && (
        <p role="alert" className="eg-alert">
          {pageError}
        </p>
      )}

      {/* Thông tin lịch sao lưu */}
      <section className="eg-card">
        <div className="eg-card-head compact">
          <h2>Lịch sao lưu tự động</h2>
        </div>
        <div className={`eg-backup-interval${intervalHours <= 0 ? " is-warning" : ""}`}>
          <Clock size={18} aria-hidden="true" />
          {intervalHours > 0
            ? `Máy chủ đang sao lưu tự động mỗi ${intervalHours} giờ.`
            : "Chưa bật sao lưu định kỳ. Bạn có thể tạo bản sao thủ công bất kỳ lúc nào."}
        </div>

        {data.lastError && (
          <p role="alert" className="eg-alert is-warning" style={{ marginTop: 12 }}>
            Lần sao lưu định kỳ gần nhất gặp lỗi: {resolveError(data.lastError)}
          </p>
        )}
      </section>

      {/* Danh sách bản sao */}
      <section className="eg-card">
        <div className="eg-card-head compact">
          <div>
            <h2>Danh sách bản sao</h2>
            {!loading && <p>{backups.length > 0 ? `${backups.length} bản sao` : "Chưa có bản sao nào"}</p>}
          </div>
        </div>

        {loading ? (
          <p className="eg-state-card">Đang tải danh sách bản sao…</p>
        ) : backups.length === 0 ? (
          <div className="eg-empty">
            <HardDrive size={32} weight="light" aria-hidden="true" />
            <strong>Chưa có bản sao nào</strong>
            <span>Nhấn "Tạo bản sao ngay" để tạo bản sao đầu tiên.</span>
          </div>
        ) : (
          <div className="eg-backup-list">
            {backups.map((b) => (
              <div key={b.name} className="eg-backup-item">
                <Database size={20} weight="light" color="var(--eg-ink-3)" aria-hidden="true" style={{ flexShrink: 0 }} />
                <div className="eg-backup-main">
                  <span className="eg-backup-name">{b.name}</span>
                  <div className="eg-backup-meta">
                    <span>{formatDateTime(b.createdAt)}</span>
                    <span>{formatSize(b.size)}</span>
                    {b.createdBy && <span>Tạo bởi: {b.createdBy}</span>}
                  </div>
                </div>
                <div className="eg-backup-actions">
                  <button
                    type="button"
                    className="eg-small-btn"
                    disabled={busy}
                    aria-label={`Kiểm tra bản sao ${b.name}`}
                    onClick={() => setVerifyTarget(b)}
                  >
                    <ShieldCheck size={15} aria-hidden="true" /> Kiểm tra
                  </button>
                  <button
                    type="button"
                    className="eg-small-btn"
                    disabled={busy}
                    aria-label={`Tải xuống ${b.name}`}
                    onClick={() => void downloadBackup(b)}
                  >
                    <DownloadSimple size={15} aria-hidden="true" /> Tải xuống
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Modal xác nhận tạo bản sao */}
      <Modal open={createOpen} title="Tạo bản sao lưu" onClose={() => setCreateOpen(false)}>
        <p style={{ marginBottom: 16 }}>
          Hệ thống sẽ tạo bản sao mới của cơ sở dữ liệu và toàn bộ ảnh tải lên, sau đó đối chiếu mã SHA-256. Quá trình có thể mất vài phút.
        </p>
        <p style={{ marginBottom: 20, color: "var(--eg-ink-3)", fontSize: 13 }}>
          Thao tác này không ảnh hưởng đến dữ liệu hiện tại.
        </p>
        <div className="eg-button-row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="eg-secondary-btn" onClick={() => setCreateOpen(false)}>
            Hủy
          </button>
          <button type="button" className="eg-primary-btn" onClick={createBackup}>
            <Plus size={18} aria-hidden="true" /> Tạo bản sao
          </button>
        </div>
      </Modal>

      {/* Modal xác nhận kiểm tra checksum */}
      {verifyTarget && (
        <Modal open={true} title="Kiểm tra bản sao" onClose={() => setVerifyTarget(null)}>
          <p style={{ marginBottom: 16 }}>
            Hệ thống sẽ đọc lại và đối chiếu mã SHA-256 của bản sao:
          </p>
          <p style={{ fontWeight: 600, marginBottom: 20, wordBreak: "break-all" }}>{verifyTarget.name}</p>
          <div className="eg-button-row" style={{ justifyContent: "flex-end" }}>
            <button type="button" className="eg-secondary-btn" onClick={() => setVerifyTarget(null)}>
              Hủy
            </button>
            <button type="button" className="eg-primary-btn" onClick={() => void verifyBackup(verifyTarget)}>
              <ShieldCheck size={18} aria-hidden="true" /> Kiểm tra ngay
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
