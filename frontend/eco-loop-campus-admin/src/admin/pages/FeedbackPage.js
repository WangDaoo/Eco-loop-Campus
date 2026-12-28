import { ArrowCounterClockwise, CheckCircle, Plus, XCircle } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import "../styles/feedback.css";
import {
  FEEDBACK_PRIORITIES,
  FEEDBACK_STATUSES,
  getFeedbackCategoryLabel,
  getFeedbackPriorityLabel,
  isOpenFeedback,
} from "../data/feedbackConfig";
import { listBins, listFeedback, saveFeedbackItem, updateFeedbackItem, updateFeedbackStatus } from "../services/supabaseStore";

const feedbackDateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Không rõ" : feedbackDateFormatter.format(date);
};
const feedbackCategories = ["Thùng đầy", "QR lỗi", "Sai phân loại", "Hư hỏng", "Khác"];

function makeCreateForm(binId = "") {
  return {
    userName: "",
    category: feedbackCategories[0],
    binId,
    priority: "medium",
    message: "",
  };
}

function buildBinMap(bins) {
  return bins.reduce((acc, bin) => {
    acc[bin.id] = bin;
    return acc;
  }, {});
}

function priorityClass(priority) {
  return `eg-priority is-${priority || "medium"}`;
}

function normalizeStatusFilter(value) {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  if (normalized === "all" || normalized === "open" || Object.prototype.hasOwnProperty.call(FEEDBACK_STATUSES, normalized)) return normalized;
  return "all";
}

export default function FeedbackPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [feedback, setFeedback] = useState([]);
  const [bins, setBins] = useState([]);
  const [filters, setFilters] = useState({ status: normalizeStatusFilter(searchParams.get("status")), priority: "all", binId: "all" });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  const [selected, setSelected] = useState(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(() => makeCreateForm());
  const [busy, setBusy] = useState(false);

  const showToast = (message, tone = "success") => {
    setToastTone(tone);
    setToast(message);
  };

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      const [feedbackResponse, binsResponse] = await Promise.all([listFeedback(), listBins()]);
      if (!active) return;
      setFeedback(feedbackResponse.data);
      setBins(binsResponse.data);
      setError(feedbackResponse.error || binsResponse.error);
      setLoading(false);
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const binMap = useMemo(() => buildBinMap(bins), [bins]);
  const rows = useMemo(() => feedback.map(item => ({ ...item, bin: binMap[item.binId] || null })), [feedback, binMap]);
  const filteredRows = useMemo(() => rows.filter(item => {
    const statusMatch = filters.status === "all" || (filters.status === "open" ? isOpenFeedback(item) : item.status === filters.status);
    const priorityMatch = filters.priority === "all" || item.priority === filters.priority;
    const binMatch = filters.binId === "all" || item.binId === filters.binId;
    return statusMatch && priorityMatch && binMatch;
  }), [rows, filters]);

  const updateStatusFilter = value => {
    setFilters(current => ({ ...current, status: value }));
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete("status");
    else next.set("status", value);
    setSearchParams(next);
  };

  const counts = useMemo(() => ({
    waiting: rows.filter(item => item.status === "unread").length,
    processing: rows.filter(item => item.status === "in_progress").length,
    resolved: rows.filter(item => item.status === "resolved" || item.status === "read").length,
    high: rows.filter(item => isOpenFeedback(item) && item.priority === "high").length,
  }), [rows]);

  const patchFeedback = async (item, updates, successMessage) => {
    setBusy(true);
    const response = await updateFeedbackItem(item, updates);
    setBusy(false);
    if (response.data) {
      setFeedback(current => current.map(row => row.id === item.id ? response.data : row));
      setError(null);
      showToast(successMessage);
      if (selected?.id === item.id) setSelected(response.data);
    } else {
      showToast(response.error?.message || "Không lưu được ghi chú phản hồi", "danger");
    }
    return response.data;
  };

  const changeStatus = async (item, status, message) => {
    setBusy(true);
    const response = await updateFeedbackStatus(item, status);
    setBusy(false);
    if (response.data) {
      setFeedback(current => current.map(row => row.id === item.id ? response.data : row));
      setError(null);
      showToast(message);
      if (selected?.id === item.id) setSelected(response.data);
    } else {
      showToast(response.error?.message || "Không cập nhật được trạng thái phản hồi", "danger");
    }
  };

  const openDetail = item => {
    setSelected(item);
    setNoteDraft(item.adminNote || "");
  };

  const saveNote = async () => {
    if (!selected) return;
    const updated = await patchFeedback(selected, { adminNote: noteDraft }, "Đã lưu ghi chú phản hồi");
    if (updated) setSelected(updated);
  };

  const openCreate = () => {
    setCreateForm(makeCreateForm(bins[0]?.id || ""));
    setCreateOpen(true);
  };

  const updateCreateForm = (field, value) => {
    setCreateForm(current => ({ ...current, [field]: value }));
  };

  const createFeedback = async event => {
    event.preventDefault();
    if (!createForm.message.trim()) {
      showToast("Nhập nội dung phản hồi trước khi lưu", "danger");
      return;
    }
    setBusy(true);
    const response = await saveFeedbackItem({
      ...createForm,
      userName: createForm.userName.trim() || "Admin Eco-loop Campus",
      message: createForm.message.trim(),
      status: "unread",
      adminNote: "",
    });
    setBusy(false);
    if (!response.data) {
      showToast(response.error?.message || "Không tạo được phản hồi", "danger");
      return;
    }
    setFeedback(current => [response.data, ...current.filter(row => row.id !== response.data.id)]);
    setError(null);
    showToast("Đã tạo phản hồi mới");
    setCreateOpen(false);
  };

  const selectedBin = selected ? binMap[selected.binId] || null : null;

  const columns = [
    {
      key: "userName",
      label: "Người gửi / Loại",
      render: row => (
        <div className="eg-sender-cell">
          <strong>{row.userName}</strong>
          <span>{getFeedbackCategoryLabel(row.category)}</span>
        </div>
      ),
    },
    {
      key: "bin",
      label: "Thùng liên quan",
      render: row => row.bin ? (
        <div className="eg-bin-cell">
          <strong>{row.bin.name}</strong>
          <span>{row.bin.location}</span>
        </div>
      ) : <span className="eg-cell-muted">Chưa gắn thùng</span>,
    },
    {
      key: "priority",
      label: "Ưu tiên",
      render: row => <span className={priorityClass(row.priority)}>{getFeedbackPriorityLabel(row.priority)}</span>,
    },
    { key: "message", label: "Nội dung", render: row => <span className="eg-text-cell">{row.message}</span> },
    {
      key: "status",
      label: "Trạng thái",
      render: row => <StatusBadge status={row.status}>{FEEDBACK_STATUSES[row.status]}</StatusBadge>,
    },
    { key: "timestamp", label: "Thời gian", className: "is-nowrap", render: row => formatDate(row.timestamp) },
    {
      key: "action",
      label: "",
      render: row => (
        <div className="eg-table-actions">
          {row.status === "unread" && (
            <button type="button" className="eg-small-btn" disabled={busy} aria-label={`Nhận xử lý ${row.id}`} onClick={() => changeStatus(row, "in_progress", "Đã nhận xử lý phản hồi")}>Nhận xử lý</button>
          )}
          {row.status === "in_progress" && (
            <button type="button" className="eg-small-btn success" disabled={busy} aria-label={`Hoàn tất ${row.id}`} onClick={() => changeStatus(row, "resolved", "Đã đánh dấu xử lý xong")}>Hoàn tất</button>
          )}
          <button type="button" className="eg-small-btn" aria-label={`Mở chi tiết ${row.id}`} onClick={() => openDetail(row)}>Chi tiết</button>
        </div>
      ),
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Phản hồi</h1>
          <p>Tiếp nhận và xử lý ý kiến từ sinh viên về thùng rác và hệ thống.</p>
        </div>
        <div className="eg-button-row">
          <button type="button" className="eg-primary-btn" onClick={openCreate}><Plus size={16} weight="bold" aria-hidden="true" />Tạo phản hồi</button>
        </div>
      </div>

      {error && <section className="eg-alert">Không tải được dữ liệu. Kiểm tra kết nối mạng hoặc liên hệ quản trị hệ thống.</section>}

      <section className="eg-stat-grid" aria-label="Tóm tắt phản hồi">
        {[
          { label: "Chờ tiếp nhận", value: counts.waiting, hint: "Chưa có người nhận xử lý" },
          { label: "Đang xử lý", value: counts.processing, hint: "Đã nhận, chưa hoàn tất" },
          { label: "Cần làm gấp", value: counts.high, hint: "Chưa xong và có mức ưu tiên cao" },
          { label: "Đã xử lý", value: counts.resolved, hint: `Trên tổng số ${rows.length} phản hồi` },
        ].map(item => (
          <article className="eg-stat-card" key={item.label}>
            <div>
              <span>{item.label}</span>
              <strong>{loading ? <span className="eg-skeleton is-stat" aria-label="Đang tải" /> : item.value}</strong>
              <small>{item.hint}</small>
            </div>
          </article>
        ))}
      </section>

      <section className="eg-card">
        <div className="eg-filter-row">
          <label>
            Trạng thái
            <select aria-label="Trạng thái" value={filters.status} onChange={event => updateStatusFilter(event.target.value)}>
              <option value="all">Tất cả</option>
              <option value="open">Chưa xong (chờ hoặc đang xử lý)</option>
              {Object.entries(FEEDBACK_STATUSES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Ưu tiên
            <select value={filters.priority} onChange={event => setFilters(current => ({ ...current, priority: event.target.value }))}>
              <option value="all">Tất cả</option>
              {Object.entries(FEEDBACK_PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label>
            Thùng
            <select value={filters.binId} onChange={event => setFilters(current => ({ ...current, binId: event.target.value }))}>
              <option value="all">Tất cả</option>
              {bins.map(bin => <option key={bin.id} value={bin.id}>{bin.name}</option>)}
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={filteredRows} loading={loading} emptyText={rows.length ? "Không có phản hồi nào khớp bộ lọc." : "Chưa có phản hồi nào."} />
      </section>

      <Modal open={createOpen} title="Tạo phản hồi" onClose={() => setCreateOpen(false)}>
        <form className="eg-form" onSubmit={createFeedback}>
          <label>
            Người gửi
            <input value={createForm.userName} onChange={event => updateCreateForm("userName", event.target.value)} placeholder="Admin Eco-loop Campus" />
          </label>
          <label>
            Loại phản hồi
            <select value={createForm.category} onChange={event => updateCreateForm("category", event.target.value)}>
              {feedbackCategories.map(category => <option key={category} value={category}>{category}</option>)}
            </select>
          </label>
          <label>
            Thùng liên quan
            <select value={createForm.binId} onChange={event => updateCreateForm("binId", event.target.value)}>
              <option value="">Không gắn với thùng nào</option>
              {bins.map(bin => <option key={bin.id} value={bin.id}>{bin.name}</option>)}
            </select>
          </label>
          <label>
            Mức ưu tiên
            <select value={createForm.priority} onChange={event => updateCreateForm("priority", event.target.value)}>
              {Object.entries(FEEDBACK_PRIORITIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <label className="eg-wide-field">
            Nội dung phản hồi
            <textarea value={createForm.message} onChange={event => updateCreateForm("message", event.target.value)} rows={4} />
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => setCreateOpen(false)}>Hủy</button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>Lưu phản hồi</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(selected)} title="Chi tiết phản hồi" onClose={() => setSelected(null)}>
        {selected && (
          <div className="eg-feedback-detail">
            <dl className="eg-fact-list">
              <div><dt>Người gửi</dt><dd>{selected.userName}</dd></div>
              <div><dt>Loại</dt><dd>{getFeedbackCategoryLabel(selected.category)}</dd></div>
              <div><dt>Thời gian</dt><dd>{formatDate(selected.timestamp)}</dd></div>
              <div><dt>Mức độ</dt><dd><span className={priorityClass(selected.priority)}>{getFeedbackPriorityLabel(selected.priority)}</span></dd></div>
              <div>
                <dt>Thùng liên quan</dt>
                <dd>{selectedBin ? <>{selectedBin.name}<small>{selectedBin.location}</small></> : "Chưa gắn thùng"}</dd>
              </div>
              <div><dt>Tình trạng</dt><dd><StatusBadge status={selected.status}>{FEEDBACK_STATUSES[selected.status]}</StatusBadge></dd></div>
            </dl>
            <blockquote className="eg-quote">{selected.message}</blockquote>
            <div className="eg-form is-single">
              <label>
                Ghi chú xử lý
                <textarea value={noteDraft} onChange={event => setNoteDraft(event.target.value)} rows={3} placeholder="Đã làm gì, ai phụ trách, hẹn khi nào xong…" />
              </label>
            </div>
            <div className="eg-form-actions">
              <div className="eg-actions-start">
                {isOpenFeedback(selected) ? (
                  <>
                    <button type="button" className="eg-secondary-btn" disabled={busy} onClick={() => changeStatus(selected, "resolved", "Đã đánh dấu xử lý xong")}>
                      <CheckCircle size={17} aria-hidden="true" />Đánh dấu đã xử lý
                    </button>
                    <button type="button" className="eg-danger-btn" disabled={busy} onClick={() => changeStatus(selected, "rejected", "Đã từ chối phản hồi")}>
                      <XCircle size={17} aria-hidden="true" />Từ chối
                    </button>
                  </>
                ) : (
                  <button type="button" className="eg-secondary-btn" disabled={busy} onClick={() => changeStatus(selected, "in_progress", "Đã mở lại phản hồi")}>
                    <ArrowCounterClockwise size={17} aria-hidden="true" />Mở lại
                  </button>
                )}
              </div>
              <button type="button" className="eg-primary-btn" disabled={busy || noteDraft === (selected.adminNote || "")} onClick={saveNote}>Lưu ghi chú</button>
            </div>
          </div>
        )}
      </Modal>
      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
