import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { getPredictionGroup, getWasteLabel } from "../data/wasteConfig";
import useQueryText from "../hooks/useQueryText";
import { shortId } from "../services/auditPresentation";
import { correctPrediction, getModelSettings, listPredictions, setPredictionStatus } from "../services/supabaseStore";
import "../styles/scans.css";
import { matchesQuery } from "../utils/text";

const formatDate = value => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Không rõ";
  return new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" }).format(date);
};
const formatPercent = value => `${Math.round(Number(value || 0) * 100)}%`;
const reviewerNameFor = row => row.reviewerName || row.verifiedByName || row.reviewedByName || row.verifiedBy || row.reviewedBy || "";

const normalizeFilter = (value, allowedValues) => {
  const normalized = String(value || "all").trim().toLowerCase();
  return allowedValues.includes(normalized) ? normalized : "all";
};

export default function ScansPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useQueryText("q");
  const [predictions, setPredictions] = useState([]);
  const [statusFilter, setStatusFilter] = useState(() => normalizeFilter(searchParams.get("status"), ["all", "pending", "approved", "rejected"]));
  const [classFilter, setClassFilter] = useState("all");
  const [confidenceFilter, setConfidenceFilter] = useState(() => normalizeFilter(searchParams.get("confidence"), ["all", "low"]));
  const [threshold, setThreshold] = useState(0.65);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null); // { message, tone }
  const [previewRecord, setPreviewRecord] = useState(null);
  const [correctionClass, setCorrectionClass] = useState("");

  // Đồng bộ filter với URL khi điều hướng từ bên ngoài (vd. Dashboard)
  useEffect(() => {
    setStatusFilter(normalizeFilter(searchParams.get("status"), ["all", "pending", "approved", "rejected"]));
    setConfidenceFilter(normalizeFilter(searchParams.get("confidence"), ["all", "low"]));
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    async function loadData() {
      setLoading(true);
      const [predictionResult, settingsResult] = await Promise.all([listPredictions(), getModelSettings()]);
      if (!active) return;
      setPredictions(predictionResult.data);
      setThreshold(settingsResult.data.threshold || 0.65);
      setError(predictionResult.error || settingsResult.error);
      setLoading(false);
    }
    loadData();
    return () => {
      active = false;
    };
  }, []);

  const visibleRows = useMemo(() => predictions.filter(item => {
    const matchesStatus = statusFilter === "all" || item.status === statusFilter;
    const matchesClass = classFilter === "all" || item.class === classFilter;
    const matchesConfidence = confidenceFilter === "all" || (confidenceFilter === "low" && Number(item.confidence || 0) < threshold);
    const matchesSearch = matchesQuery(query, [item.id, getWasteLabel(item.class), item.source === "camera" ? "Camera" : "Tải ảnh", reviewerNameFor(item)]);
    return matchesStatus && matchesClass && matchesConfidence && matchesSearch;
  }), [classFilter, confidenceFilter, predictions, statusFilter, threshold, query]);

  const updateQueryFilter = (key, value, setter) => {
    setter(value);
    const next = new URLSearchParams(searchParams);
    if (value === "all") next.delete(key);
    else next.set(key, value);
    setSearchParams(next);
  };

  const updateStatus = async (record, status) => {
    const response = await setPredictionStatus(record, status);
    if (!response.data) {
      setError(response.error);
      setToast({ message: "Không cập nhật được lượt quét. Thử lại sau.", tone: "danger" });
      return;
    }
    setPredictions(current => current.map(item => item.id === record.id ? response.data : item));
    setError(response.error);
    setToast({ message: status === "approved" ? "Đã duyệt lượt quét" : "Đã từ chối lượt quét" });
    if (previewRecord?.id === record.id) setPreviewRecord(null);
  };

  const imageSourceFor = record => record.thumbnailUrl || "";
  const fullImageSourceFor = record => record.imageUrl || record.thumbnailUrl || "";

  const saveCorrection = async () => {
    if (!previewRecord || !correctionClass) return;
    const response = await correctPrediction(previewRecord, correctionClass);
    if (!response.data) { setError(response.error); return; }
    setToast({ message: "Đã lưu nhãn đúng và thêm ảnh vào bộ dữ liệu huấn luyện" });
    setCorrectionClass("");
  };

  const columns = [
    {
      key: "image",
      label: "Ảnh",
      render: row => {
        const imageSource = imageSourceFor(row);
        if (!imageSource && !row.imageUrl) return <span className="eg-cell-none">Chưa có ảnh</span>;
        if (!imageSource) {
          return <button type="button" className="eg-small-btn" onClick={() => setPreviewRecord(row)} aria-label={`Xem ảnh ${row.id}`}>Xem ảnh</button>;
        }
        return (
          <button type="button" className="eg-scan-thumb-btn" onClick={() => setPreviewRecord(row)} aria-label={`Xem ảnh ${row.id}`}>
            <img className="eg-scan-thumb" src={imageSource} alt={`Ảnh lượt quét ${row.id}`} loading="lazy" />
          </button>
        );
      },
    },
    { key: "id", label: "Mã", render: row => <span className="eg-code" title={row.id}>{shortId(row.id)}</span> },
    { key: "class", label: "Loại AI", render: row => getWasteLabel(row.class) },
    { key: "binGroup", label: "Nhóm thùng", render: row => <StatusBadge group={getPredictionGroup(row)}>{getPredictionGroup(row)}</StatusBadge> },
    {
      key: "confidence",
      label: "Độ tin cậy",
      render: row => {
        const isLow = Number(row.confidence || 0) < threshold;
        return isLow
          ? <span className="eg-confidence-warn">{formatPercent(row.confidence)}</span>
          : <span className="eg-confidence-ok">{formatPercent(row.confidence)}</span>;
      },
    },
    { key: "source", label: "Nguồn", render: row => row.source === "camera" ? "Camera" : "Tải ảnh" },
    { key: "status", label: "Trạng thái", render: row => <StatusBadge status={row.status} /> },
    { key: "reviewerName", label: "Người duyệt", render: row => reviewerNameFor(row) || <span className="eg-cell-none">Chưa duyệt</span> },
    { key: "timestamp", label: "Thời gian", render: row => formatDate(row.timestamp), className: "is-nowrap" },
    {
      key: "actions",
      label: "Thao tác",
      render: row => row.status === "pending" ? (
        <div className="eg-table-actions">
          <button type="button" className="eg-small-btn success" onClick={() => updateStatus(row, "approved")} aria-label={`Duyệt ${row.id}`}>Duyệt</button>
          <button type="button" className="eg-small-btn danger" onClick={() => updateStatus(row, "rejected")} aria-label={`Từ chối ${row.id}`}>Từ chối</button>
        </div>
      ) : <span className="eg-cell-none">Đã xử lý</span>,
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Duyệt kết quả AI</h1>
        </div>
        <div className="eg-page-actions">
          <span className="eg-scan-threshold">Ngưỡng độ tin cậy: {formatPercent(threshold)}</span>
        </div>
      </div>

      {loading && <section className="eg-card eg-state-card">Đang tải lượt quét...</section>}
      {error && !loading && <section className="eg-alert">Không tải được dữ liệu. Kiểm tra kết nối và thử lại.</section>}

      <section className="eg-card">
        <div className="eg-filter-row">
          <label className="is-search">
            Tìm kiếm
            <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Mã lượt quét, loại rác, người duyệt..." />
          </label>
          <label>
            Trạng thái
            <select value={statusFilter} onChange={event => updateQueryFilter("status", event.target.value, setStatusFilter)}>
              <option value="all">Tất cả</option>
              <option value="pending">Cần duyệt</option>
              <option value="approved">Đã duyệt</option>
              <option value="rejected">Từ chối</option>
            </select>
          </label>
          <label>
            Loại rác
            <select value={classFilter} onChange={event => setClassFilter(event.target.value)}>
              <option value="all">Tất cả</option>
              {Array.from(new Set(predictions.map(item => item.class))).map(className => <option key={className} value={className}>{getWasteLabel(className)}</option>)}
            </select>
          </label>
          <label>
            Độ tin cậy
            <select aria-label="Độ tin cậy" value={confidenceFilter} onChange={event => updateQueryFilter("confidence", event.target.value, setConfidenceFilter)}>
              <option value="all">Tất cả</option>
              <option value="low">Dưới ngưỡng cảnh báo</option>
            </select>
          </label>
        </div>
        <DataTable columns={columns} rows={visibleRows} emptyText="Chưa có lượt quét phù hợp bộ lọc." />
      </section>

      <Modal open={Boolean(previewRecord)} title={previewRecord ? `Ảnh lượt quét ${shortId(previewRecord.id)}` : "Ảnh lượt quét"} onClose={() => setPreviewRecord(null)}>
        {previewRecord && (
          <div className="eg-scan-preview-modal">
            {fullImageSourceFor(previewRecord) ? (
              <img className="eg-scan-preview-image" src={fullImageSourceFor(previewRecord)} alt={`Ảnh đầy đủ ${previewRecord.id}`} />
            ) : (
              <div className="eg-scan-preview-empty">Chưa có ảnh để hiển thị.</div>
            )}
            <div className="eg-scan-preview-meta">
              <div>
                <span>Mã lượt quét</span>
                <strong>{previewRecord.id}</strong>
              </div>
              <div>
                <span>Loại AI</span>
                <strong>{getWasteLabel(previewRecord.class)}</strong>
              </div>
              <div>
                <span>Nhóm thùng</span>
                <strong>{getPredictionGroup(previewRecord)}</strong>
              </div>
              <div>
                <span>Độ tin cậy</span>
                <strong className={Number(previewRecord.confidence || 0) < threshold ? "eg-warning-text" : ""}>{formatPercent(previewRecord.confidence)}</strong>
              </div>
              <div>
                <span>Nguồn</span>
                <strong>{previewRecord.source === "camera" ? "Camera" : "Tải ảnh"}</strong>
              </div>
              <div>
                <span>Thời gian</span>
                <strong>{formatDate(previewRecord.timestamp)}</strong>
              </div>
            </div>
            <div className="eg-scan-correction">
              <label>Nhãn đúng để train
                <input value={correctionClass} onChange={event => setCorrectionClass(event.target.value)} placeholder="plastic" pattern="[A-Za-z0-9_-]+" />
              </label>
              <button type="button" className="eg-secondary-btn" onClick={() => void saveCorrection()} disabled={!correctionClass}>Review và export dataset</button>
            </div>
            {previewRecord.status === "pending" ? (
              <div className="eg-button-row eg-scan-preview-actions">
                <button type="button" className="eg-small-btn success" onClick={() => updateStatus(previewRecord, "approved")} aria-label={`Duyệt ${previewRecord.id} từ ảnh xem trước`}>Duyệt</button>
                <button type="button" className="eg-small-btn danger" onClick={() => updateStatus(previewRecord, "rejected")} aria-label={`Từ chối ${previewRecord.id} từ ảnh xem trước`}>Từ chối</button>
              </div>
            ) : <span className="eg-cell-none">Lượt quét này đã được xử lý.</span>}
          </div>
        )}
      </Modal>
      <Toast message={toast?.message} tone={toast?.tone} onClose={() => setToast(null)} />
    </div>
  );
}
