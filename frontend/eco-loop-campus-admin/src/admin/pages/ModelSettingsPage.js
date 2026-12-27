import "../styles/models.css";
import { useCallback, useEffect, useState } from "react";
import DataTable from "../components/DataTable";
import ModelVersionsPanel from "../components/ModelVersionsPanel";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { BIN_GROUPS, WASTE_CLASSES } from "../data/wasteConfig";
import { getModelSettings, saveModelThreshold } from "../services/supabaseStore";

const DEFAULT_THRESHOLD = 0.65;
const toPercent = value => `${Math.round(value * 100)}%`;

const CLASS_COLUMNS = [
  { key: "label", label: "Loại rác", render: row => <span className="eg-cell-main">{row.label}</span> },
  { key: "binGroup", label: "Nhóm thùng", render: row => <StatusBadge group={row.binGroup} /> },
  { key: "key", label: "Mã lớp", render: row => <code className="eg-class-key">{row.key}</code> },
];

export default function ModelSettingsPage() {
  const [settings, setSettings] = useState(null);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState({ message: "", tone: "success" });

  const loadSettings = useCallback(async () => {
    setLoading(true);
    const response = await getModelSettings();
    setSettings(response.data);
    setThreshold(response.data.threshold || DEFAULT_THRESHOLD);
    setLoadError(response.error);
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const savedThreshold = settings?.threshold || DEFAULT_THRESHOLD;
  const changed = threshold !== savedThreshold;
  const locked = loading || saving || Boolean(loadError);

  const saveThreshold = async event => {
    event.preventDefault();
    setSaving(true);
    const response = await saveModelThreshold(threshold, settings || {});
    setSaving(false);
    if (response.error) {
      setToast({ message: "Chưa lưu được ngưỡng. Kiểm tra kết nối rồi thử lại.", tone: "danger" });
      return;
    }
    setSettings(response.data);
    setThreshold(response.data.threshold || DEFAULT_THRESHOLD);
    setToast({ message: "Đã lưu cài đặt model", tone: "success" });
  };

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Cài đặt model</h1>
          <p>Ngưỡng độ tin cậy, các loại rác AI nhận diện được và phiên bản model đang chạy.</p>
        </div>
      </div>

      {loadError && !loading && (
        <div role="alert" className="eg-alert has-action">
          <span>Không tải được cài đặt model. Kiểm tra kết nối với máy chủ.</span>
          <button type="button" className="eg-small-btn" onClick={() => void loadSettings()}>Thử lại</button>
        </div>
      )}

      <div className="eg-two-col">
        <form className="eg-card eg-threshold-card" onSubmit={saveThreshold} aria-busy={loading}>
          <div className="eg-card-head">
            <div>
              <h2>Ngưỡng độ tin cậy</h2>
              <p>Lượt quét dưới ngưỡng được tô cảnh báo ở trang Lượt quét và đưa vào việc cần xử lý ở trang Tổng quan.</p>
            </div>
          </div>

          <output className="eg-threshold-number" htmlFor="model-threshold">{toPercent(threshold)}</output>
          <div className="eg-threshold-range">
            <input
              id="model-threshold"
              type="range"
              min="0.3"
              max="0.95"
              step="0.05"
              value={threshold}
              disabled={locked}
              aria-label="Ngưỡng độ tin cậy"
              aria-valuetext={toPercent(threshold)}
              onChange={event => setThreshold(Number(event.target.value))}
            />
            <div className="eg-threshold-scale" aria-hidden="true">
              <span>30% · ít cảnh báo hơn</span>
              <span>nhiều cảnh báo hơn · 95%</span>
            </div>
          </div>

          <dl className="eg-fact-list">
            <div>
              <dt>Model đang dùng</dt>
              <dd>{settings?.modelName || "—"}</dd>
            </div>
            <div>
              <dt>Phạm vi nhận diện</dt>
              <dd>{WASTE_CLASSES.length} loại rác, {BIN_GROUPS.length} nhóm thùng</dd>
            </div>
          </dl>

          <div className="eg-form-actions eg-threshold-actions">
            {changed && (
              <button type="button" className="eg-secondary-btn" disabled={saving} onClick={() => setThreshold(savedThreshold)}>
                Về mức đang lưu ({toPercent(savedThreshold)})
              </button>
            )}
            <button type="submit" className="eg-primary-btn" disabled={locked || !changed}>
              {saving ? "Đang lưu..." : "Lưu cài đặt"}
            </button>
          </div>
        </form>

        <section className="eg-card">
          <div className="eg-card-head">
            <div>
              <h2>Loại rác và nhóm thùng</h2>
              <p>Kết quả nhận diện được xếp vào thùng theo bảng này.</p>
            </div>
          </div>
          <DataTable compact columns={CLASS_COLUMNS} rows={WASTE_CLASSES} />
        </section>
      </div>

      <ModelVersionsPanel />
      <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(current => ({ ...current, message: "" }))} />
    </div>
  );
}
