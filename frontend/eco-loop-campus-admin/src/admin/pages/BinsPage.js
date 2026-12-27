import { Article, Clock, PencilSimple, Plus, Printer, QrCode, Scan } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { QRCodeSVG } from "qrcode.react";
import { useSearchParams } from "react-router-dom";
import CampusPositionPicker from "../components/CampusPositionPicker";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { BIN_GROUPS } from "../data/wasteConfig";
import useQueryText from "../hooks/useQueryText";
import { matchesQuery } from "../utils/text";
import { applyBinRealtimeChange, buildStationQrCode, buildStationQrPayload, collectBin, getBinContents, listBins, listRecyclingSubmissions, saveBin, subscribeBins, updateBinStatus } from "../services/supabaseStore";
import "../styles/bins.css";

const emptyForm = {
  id: "",
  name: "",
  binGroup: "Tái chế",
  location: "",
  building: "",
  floor: "1",
  qrCode: "",
  status: "active",
  capacity: 0,
  mapX: "",
  mapY: "",
};

function normalizeNumber(value, fallback = null) {
  if (value === "" || value === null || value === undefined) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizePercent(value, fallback = null) {
  const parsed = normalizeNumber(value, fallback);
  if (parsed === null || parsed === undefined) return parsed;
  return Math.max(0, Math.min(100, parsed));
}

function statusCode(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

function normalizeStatusFilter(value) {
  const normalized = typeof value === "string" ? value.trim().toLowerCase() : "";
  return ["all", "attention", "active", "full", "maintenance"].includes(normalized) ? normalized : "all";
}

function toForm(bin) {
  return {
    id: bin.id || "",
    name: bin.name || "",
    binGroup: bin.binGroup || "Tái chế",
    location: bin.location || "",
    building: bin.building || "",
    floor: bin.floor || "1",
    qrCode: bin.qrCode || "",
    status: statusCode(bin.status) || "active",
    capacity: normalizePercent(bin.capacity, 0),
    mapX: bin.mapX ?? "",
    mapY: bin.mapY ?? "",
  };
}

function buildNextStationId(bins) {
  const highestSequence = bins.reduce((highest, bin) => {
    const match = String(bin.id || "").trim().match(/^ECL-BIN-(\d{4})$/i);
    return match ? Math.max(highest, Number(match[1])) : highest;
  }, 0);
  return `ECL-BIN-${String(highestSequence + 1).padStart(4, "0")}`;
}

function buildScanLink(binId) {
  return `#/ai-test?binId=${encodeURIComponent(binId)}`;
}

const DATE_TIME = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });

function formatDateTime(value, fallback = "Không rõ") {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? DATE_TIME.format(date) : fallback;
}

/** Tờ in dán lên thùng: nằm ngoài khung ứng dụng nên bản in chỉ có đúng mã QR và tên trạm. */
function StationPrintSheet({ station }) {
  useEffect(() => {
    document.body.classList.add("has-print-sheet");
    return () => document.body.classList.remove("has-print-sheet");
  }, []);

  return createPortal(
    <div className="eg-print-sheet" aria-hidden="true">
      <p className="eg-print-brand">Eco-loop Campus</p>
      <QRCodeSVG value={buildStationQrPayload(station)} size={320} level="M" includeMargin />
      <h1>{station.name}</h1>
      <p>{station.location}</p>
      <p className="eg-print-code">{buildStationQrCode(station.qrCode || station.id)}</p>
      <p className="eg-print-hint">Mở ứng dụng Eco-loop Campus và quét mã này trước khi bỏ rác.</p>
    </div>,
    document.body,
  );
}

function needsAttention(bin) {
  const status = statusCode(bin.status);
  return status === "maintenance" || status === "full" || Number(bin.capacity || 0) >= 85;
}

function needsCollection(bin) {
  return statusCode(bin.status) === "full" || Number(bin.capacity || 0) >= 85;
}

export default function BinsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [bins, setBins] = useState([]);
  const [statusFilter, setStatusFilter] = useState(() => normalizeStatusFilter(searchParams.get("status")));
  const [query, setQuery] = useQueryText("q");
  const [selectedQr, setSelectedQr] = useState(null);
  const [historyBin, setHistoryBin] = useState(null);
  const [contentsBin, setContentsBin] = useState(null);
  const [binContents, setBinContents] = useState(null);
  const [contentsLoading, setContentsLoading] = useState(false);
  const [collectionSaving, setCollectionSaving] = useState(false);
  const [submissions, setSubmissions] = useState([]);
  const [editingBin, setEditingBin] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [loadKey, setLoadKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      setError(null);
      const [response, submissionResponse] = await Promise.all([listBins(), listRecyclingSubmissions()]);
      if (!active) return;
      setBins(response.data);
      setSubmissions(submissionResponse.data);
      setError(response.error || submissionResponse.error);
      setLoading(false);
    }
    loadData();
    return () => {
      active = false;
    };
  }, [loadKey]);

  useEffect(() => {
    const unsubscribe = subscribeBins(payload => {
      setBins(current => applyBinRealtimeChange(current, payload));
      setError(null);
    });
    return unsubscribe;
  }, []);

  const toggleStatus = async bin => {
    const nextStatus = statusCode(bin.status) === "maintenance" ? "active" : "maintenance";
    const response = await updateBinStatus(bin, nextStatus);
    if (!response.data) {
      setError(response.error);
      setToastTone("danger");
      setToast("Không cập nhật được trạng thái thùng.");
      return;
    }
    setBins(current => current.map(item => item.id === bin.id ? response.data : item));
    setError(response.error);
    setToastTone("success");
    setToast("Đã cập nhật trạng thái thùng");
  };

  const openContents = async bin => {
    setContentsBin(bin);
    setBinContents(null);
    setContentsLoading(true);
    const response = await getBinContents(bin.id);
    setBinContents(response.data);
    setContentsLoading(false);
    if (response.error) {
      setToastTone("danger");
      setToast("Không tải được nội dung thùng.");
    }
  };

  const collectContents = async () => {
    if (!contentsBin || collectionSaving) return;
    setCollectionSaving(true);
    const response = await collectBin(contentsBin.id, "Admin xác nhận đã thu gom");
    if (!response.data) {
      setCollectionSaving(false);
      setToastTone("danger");
      setToast("Không ghi nhận được đợt thu gom.");
      return;
    }
    const refreshed = await getBinContents(contentsBin.id);
    setBinContents(refreshed.data);
    setBins(current => current.map(item => item.id === contentsBin.id
      ? { ...item, capacity: 0, status: statusCode(item.status) === "full" ? "active" : item.status }
      : item));
    setCollectionSaving(false);
    setToastTone("success");
    setToast("Đã ghi nhận thu gom. Lượng rác hiện tại đã về 0.");
  };

  const openCreateForm = () => {
    const id = buildNextStationId(bins);
    setEditingBin({ mode: "create" });
    setForm({ ...emptyForm, id, qrCode: buildStationQrCode(id), mapX: "50", mapY: "50" });
  };

  const openEditForm = bin => {
    setEditingBin(bin);
    setForm(toForm(bin));
  };

  const closeForm = () => {
    setEditingBin(null);
    setForm(emptyForm);
  };

  const updateForm = (key, value) => {
    setForm(current => ({ ...current, [key]: value }));
  };

  const submitForm = async event => {
    event.preventDefault();
    const id = form.id.trim();
    const payload = {
      id,
      name: form.name.trim(),
      binGroup: form.binGroup,
      location: form.location.trim(),
      building: form.building.trim(),
      floor: form.floor.trim(),
      qrCode: buildStationQrCode(id),
      status: statusCode(form.status) || "active",
      capacity: normalizePercent(form.capacity, 0),
      mapX: normalizePercent(form.mapX),
      mapY: normalizePercent(form.mapY),
    };

    if (!payload.id || !payload.name || !payload.location) {
      setToastTone("danger");
      setToast("Nhập đầy đủ tên trạm và vị trí trước khi lưu.");
      return;
    }

    if (editingBin?.mode === "create" && bins.some(bin => String(bin.id || "").trim().toLowerCase() === id.toLowerCase())) {
      setToastTone("danger");
      setToast("Mã thùng đã tồn tại. Chọn mã khác trước khi lưu.");
      return;
    }
    if (payload.qrCode && bins.some(bin => bin.id !== id && String(bin.qrCode || "").trim().toLowerCase() === payload.qrCode.toLowerCase())) {
      setToastTone("danger");
      setToast("Mã QR đã tồn tại. Chọn mã QR khác trước khi lưu.");
      return;
    }

    setSaving(true);
    const response = await saveBin(payload);
    if (!response.data) {
      setError(response.error);
      setSaving(false);
      setToastTone("danger");
      setToast("Không lưu được trạm. Kiểm tra kết nối mạng và thử lại.");
      return;
    }
    setBins(current => [response.data, ...current.filter(item => item.id !== response.data.id)]);
    setError(response.error);
    setSaving(false);
    closeForm();
    setToastTone("success");
    setToast(editingBin?.mode === "create" ? "Đã thêm trạm QR" : "Đã cập nhật trạm QR");
  };

  const visibleBins = useMemo(() => bins.filter(bin => {
    if (statusFilter !== "all") {
      if (statusFilter === "attention") { if (!needsAttention(bin)) return false; }
      else if (statusCode(bin.status) !== statusFilter) return false;
    }
    if (query) return matchesQuery(query, [bin.name, bin.id, bin.location]);
    return true;
  }), [bins, statusFilter, query]);

  const confirmedHistory = useMemo(() => submissions
    .filter(item => item.binId === historyBin?.id && String(item.status || "").toUpperCase() === "POINT_CONFIRMED")
    .sort((a, b) => new Date(b.verifiedAt || b.createdAt || 0) - new Date(a.verifiedAt || a.createdAt || 0)), [submissions, historyBin]);

  const binGroupOptions = useMemo(() => {
    const labels = new Set(BIN_GROUPS.map(group => group.label));
    bins.forEach(bin => {
      const label = typeof bin.binGroup === "string" ? bin.binGroup.trim() : "";
      if (label) labels.add(label);
    });
    const formLabel = typeof form.binGroup === "string" ? form.binGroup.trim() : "";
    if (formLabel) labels.add(formLabel);
    return Array.from(labels);
  }, [bins, form.binGroup]);

  const updateStatusFilter = value => {
    const nextValue = normalizeStatusFilter(value);
    setStatusFilter(nextValue);
    const next = new URLSearchParams(searchParams);
    if (nextValue === "all") next.delete("status");
    else next.set("status", nextValue);
    setSearchParams(next);
  };

  const columns = [
    {
      key: "name",
      label: "Trạm / Thùng",
      render: row => (
        <div>
          <span className="eg-cell-main">{row.name}</span>
          <span className="eg-cell-sub">{row.id}</span>
        </div>
      ),
    },
    {
      key: "binGroup",
      label: "Nhóm",
      render: row => row.binGroup ? <StatusBadge group={row.binGroup} /> : "—",
    },
    { key: "location", label: "Vị trí" },
    {
      key: "capacity",
      label: "Mức đầy",
      render: row => {
        const pct = normalizePercent(row.capacity, 0);
        const warn = needsCollection(row);
        return (
          <div className="eg-bins-fill">
            <div className="eg-bins-bar">
              <span style={{ width: `${pct}%` }} className={warn ? "is-warning" : ""} />
            </div>
            <span className="eg-bins-pct">
              {pct}%{warn && <em className="eg-bins-warn"> · Cần thu gom</em>}
            </span>
          </div>
        );
      },
    },
    {
      key: "status",
      label: "Trạng thái",
      render: row => <StatusBadge status={row.status} />,
    },
    {
      key: "actions",
      label: "",
      className: "is-nowrap",
      render: row => (
        <div className="eg-table-actions">
          <button type="button" className="eg-icon-btn is-small" aria-label={`QR ${row.id}`} title="Xem mã QR" onClick={() => setSelectedQr(row)}>
            <QrCode size={15} weight="bold" aria-hidden="true" />
          </button>
          <button type="button" className="eg-icon-btn is-small" aria-label={`Nội dung ${row.id}`} title="Nội dung hiện tại" onClick={() => openContents(row)}>
            <Article size={15} weight="bold" aria-hidden="true" />
          </button>
          <button type="button" className="eg-icon-btn is-small" aria-label={`Lịch sử ${row.id}`} title="Lịch sử vật phẩm" onClick={() => setHistoryBin(row)}>
            <Clock size={15} weight="bold" aria-hidden="true" />
          </button>
          <button type="button" className="eg-icon-btn is-small" aria-label={`Sửa ${row.id}`} title="Chỉnh sửa thông tin" onClick={() => openEditForm(row)}>
            <PencilSimple size={15} weight="bold" aria-hidden="true" />
          </button>
          <button type="button" className="eg-small-btn" onClick={() => toggleStatus(row)}>
            {statusCode(row.status) === "maintenance" ? "Mở lại" : "Bảo trì"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Thùng rác / Trạm QR</h1>
          <p>Quản lý điểm thu gom và trạm QR trong khuôn viên trường.</p>
        </div>
        <button type="button" className="eg-primary-btn" onClick={openCreateForm}>
          <Plus size={17} weight="bold" aria-hidden="true" /> Thêm trạm
        </button>
      </div>

      {!loading && error && (
        <div className="eg-alert has-action" role="alert">
          <span>Không tải được dữ liệu. Kiểm tra kết nối và thử lại.</span>
          <button type="button" className="eg-secondary-btn" onClick={() => setLoadKey(k => k + 1)}>
            Thử lại
          </button>
        </div>
      )}

      <section className="eg-card">
        <div className="eg-filter-row">
          <label className="is-search">
            Tìm kiếm
            <input
              type="search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Tên trạm, mã, vị trí..."
              aria-label="Tìm kiếm trạm"
            />
          </label>
          <label>
            Trạng thái
            <select aria-label="Trạng thái" value={statusFilter} onChange={event => updateStatusFilter(event.target.value)}>
              <option value="all">Tất cả</option>
              <option value="attention">Cần kiểm tra</option>
              <option value="active">Hoạt động</option>
              <option value="full">Đầy</option>
              <option value="maintenance">Bảo trì</option>
            </select>
          </label>
        </div>
        <DataTable
          columns={columns}
          rows={visibleBins}
          loading={loading}
          emptyText={
            query || statusFilter !== "all"
              ? "Không tìm thấy trạm nào phù hợp."
              : "Chưa có trạm thu gom. Nhấn «Thêm trạm» để bắt đầu."
          }
        />
      </section>

      {/* Modal xem mã QR */}
      <Modal open={Boolean(selectedQr)} title="Mã QR trạm" onClose={() => setSelectedQr(null)}>
        {selectedQr && (
          <div className="eg-qr-box">
            <div className="eg-qr-preview" aria-label={`Mã QR trạm ${selectedQr.id}`}>
              <QRCodeSVG value={buildStationQrPayload(selectedQr)} size={200} level="M" includeMargin />
            </div>
            <div className="eg-qr-station">
              <strong>{selectedQr.name}</strong>
              <span>{selectedQr.location}</span>
              <span className="eg-qr-code-text">{selectedQr.qrCode}</span>
            </div>
            <details className="eg-qr-details">
              <summary>Nội dung chứa trong mã</summary>
              <code className="eg-qr-payload">{buildStationQrPayload(selectedQr)}</code>
            </details>
            <div className="eg-form-actions">
              <a className="eg-secondary-btn" href={buildScanLink(selectedQr.id)}>
                <Scan size={16} weight="bold" aria-hidden="true" /> Mở kiểm thử AI
              </a>
              <button type="button" className="eg-primary-btn" onClick={() => window.print()}>
                <Printer size={16} weight="bold" aria-hidden="true" /> In mã QR
              </button>
            </div>
          </div>
        )}
      </Modal>

      {selectedQr && <StationPrintSheet station={selectedQr} />}

      {/* Modal lịch sử vật phẩm */}
      <Modal
        open={Boolean(historyBin)}
        title={historyBin ? `Lịch sử vật phẩm — ${historyBin.name}` : "Lịch sử vật phẩm"}
        onClose={() => setHistoryBin(null)}
      >
        {confirmedHistory.length === 0 ? (
          <p className="eg-muted-block">Chưa có vật phẩm nào được xác nhận cho thùng này.</p>
        ) : (
          <DataTable
            columns={[
              { key: "wasteTypeName", label: "Loại rác", render: row => <strong>{row.wasteTypeName || row.wasteTypeId}</strong> },
              { key: "actualQuantity", label: "Số lượng", render: row => `${row.actualQuantity || row.quantity} ${row.unit || ""}` },
              { key: "userName", label: "Sinh viên", render: row => row.userName || row.userId },
              { key: "verifiedAt", label: "Xác nhận lúc", render: row => formatDateTime(row.verifiedAt) },
            ]}
            rows={confirmedHistory}
            emptyText="Chưa có vật phẩm nào được xác nhận."
          />
        )}
      </Modal>

      {/* Modal nội dung hiện tại */}
      <Modal
        open={Boolean(contentsBin)}
        title={contentsBin ? `Nội dung hiện tại — ${contentsBin.name}` : "Nội dung hiện tại"}
        onClose={() => setContentsBin(null)}
      >
        {contentsLoading && <p className="eg-muted-block">Đang tải nội dung thùng...</p>}
        {!contentsLoading && binContents && (
          <div className="eg-bin-contents">
            <dl className="eg-fact-list">
              <div>
                <dt>Tổng hiện tại</dt>
                <dd>{binContents.totalsByUnit?.length ? binContents.totalsByUnit.map(item => `${item.quantity} ${item.unit}`).join(" · ") : (binContents.totalQuantity || 0)}</dd>
              </div>
              <div>
                <dt>Thu gom gần nhất</dt>
                <dd>{formatDateTime(binContents.lastCollectedAt, "Chưa thu gom")}</dd>
              </div>
            </dl>
            <DataTable
              columns={[
                { key: "wasteTypeName", label: "Loại rác", render: row => <strong>{row.wasteTypeName || row.wasteTypeId}</strong> },
                { key: "quantity", label: "Số lượng", render: row => `${row.quantity} ${row.unit || ""}` },
              ]}
              rows={binContents.items || []}
              emptyText="Thùng đang trống."
            />
            <h3 className="eg-bins-subhead">Lịch sử thu gom</h3>
            <DataTable
              columns={[
                { key: "collectedAt", label: "Thời gian", render: row => formatDateTime(row.collectedAt) },
                { key: "collectedBy", label: "Người xác nhận" },
                { key: "note", label: "Ghi chú" },
              ]}
              rows={binContents.collections || []}
              emptyText="Chưa có đợt thu gom nào."
            />
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" onClick={() => setContentsBin(null)}>Đóng</button>
              <button type="button" className="eg-primary-btn" onClick={collectContents} disabled={collectionSaving}>
                {collectionSaving ? "Đang ghi nhận..." : "Đã thu gom"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Modal thêm / sửa trạm */}
      <Modal
        open={Boolean(editingBin)}
        title={editingBin?.mode === "create" ? "Thêm trạm QR" : "Sửa trạm QR"}
        onClose={closeForm}
      >
        <form className="eg-form eg-bin-form" onSubmit={submitForm}>
          <label>
            Tên trạm
            <input required value={form.name} onChange={event => updateForm("name", event.target.value)} placeholder="Thùng tái chế A1" aria-label="Tên trạm" />
          </label>
          <label>
            Nhóm rác
            <select value={form.binGroup} onChange={event => updateForm("binGroup", event.target.value)} aria-label="Nhóm rác">
              {binGroupOptions.map(label => <option key={label} value={label}>{label}</option>)}
            </select>
          </label>
          <label className="eg-wide-field">
            Vị trí
            <input required value={form.location} onChange={event => updateForm("location", event.target.value)} placeholder="Nhà A1 - tầng 1" aria-label="Vị trí" />
          </label>
          <label>
            Tòa nhà
            <input value={form.building} onChange={event => updateForm("building", event.target.value)} placeholder="A1" aria-label="Tòa nhà" />
          </label>
          <label>
            Tầng
            <input value={form.floor} onChange={event => updateForm("floor", event.target.value)} placeholder="1" aria-label="Tầng" />
          </label>
          <label>
            Mức đầy (%)
            <input type="number" min="0" max="100" value={form.capacity} onChange={event => updateForm("capacity", event.target.value)} />
          </label>
          <label>
            Trạng thái
            <select value={form.status} onChange={event => updateForm("status", event.target.value)} aria-label="Trạng thái">
              <option value="active">Hoạt động</option>
              <option value="full">Đầy</option>
              <option value="maintenance">Bảo trì</option>
            </select>
          </label>
          <div className="eg-wide-field eg-map-field">
            <p>Vị trí trên bản đồ: bấm vào bản đồ hoặc kéo dấu tròn.</p>
            <CampusPositionPicker
              x={form.mapX}
              y={form.mapY}
              onChange={(mapX, mapY) => setForm(current => ({ ...current, mapX, mapY }))}
            />
          </div>
          <label>
            Tọa độ X (% từ trái)
            <input type="number" min="0" max="100" step="0.1" value={form.mapX} onChange={event => updateForm("mapX", event.target.value)} placeholder="30" />
          </label>
          <label>
            Tọa độ Y (% từ trên)
            <input type="number" min="0" max="100" step="0.1" value={form.mapY} onChange={event => updateForm("mapY", event.target.value)} placeholder="78" />
          </label>
          <div className="eg-wide-field eg-bin-codes">
            <label>
              Mã thùng tự sinh
              <input value={form.id} readOnly aria-label="Mã thùng tự sinh" />
            </label>
            <label>
              Mã QR tự sinh
              <input value={buildStationQrCode(form.id)} readOnly aria-label="Mã QR tự sinh" />
            </label>
          </div>
          <div className="eg-form-actions eg-wide-field">
            <button type="button" className="eg-secondary-btn" onClick={closeForm}>Hủy</button>
            <button type="submit" className="eg-primary-btn" disabled={saving}>
              {saving ? "Đang lưu..." : "Lưu trạm"}
            </button>
          </div>
        </form>
      </Modal>

      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
