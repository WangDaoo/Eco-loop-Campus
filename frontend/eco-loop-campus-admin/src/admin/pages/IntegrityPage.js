import "../styles/integrity.css";
import { ClockCounterClockwise, ShieldCheck } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import Toast from "../components/Toast";
import {
  RESOURCE_LABELS,
  auditAction,
  auditChanges,
  auditObjectName,
  fieldLabel,
  formatAuditTime,
  formatAuditValue,
  resourceLabel,
  shortId,
} from "../services/auditPresentation";
import {
  loadAuditLog,
  loadRiskSettings,
  saveRiskSettings,
} from "../services/supabaseStore";

const TABS = [
  { id: "log", label: "Nhật ký thao tác", Icon: ClockCounterClockwise },
  { id: "limits", label: "Ngưỡng bất thường", Icon: ShieldCheck },
];

const LIMITS = [
  ["maxItemQuantity", "Số món tối đa mỗi lượt gửi", "1"],
  ["maxSubmissionsPerHour", "Số lượt gửi tối đa mỗi giờ cho một người", "1"],
  ["maxKgQuantity", "Khối lượng tối đa mỗi lượt gửi (kg)", "0.01"],
  ["maxGQuantity", "Khối lượng tối đa mỗi lượt gửi (g)", "0.01"],
];

const RESOURCE_OPTIONS = Object.entries(RESOURCE_LABELS).sort(([, a], [, b]) => a.localeCompare(b, "vi"));

const PAGE_SIZE = 25;

function AuditDetail({ row }) {
  const changes = auditChanges(row);
  const isUpdate = Boolean(row.beforeData && row.afterData);
  return (
    <>
      <dl className="eg-fact-list">
        <div><dt>Thời gian</dt><dd>{formatAuditTime(row.createdAt)}</dd></div>
        <div><dt>Người thao tác</dt><dd>{row.actorName || row.actorId || "Hệ thống"}</dd></div>
        <div><dt>Dữ liệu</dt><dd>{resourceLabel(row.resource)}</dd></div>
        <div><dt>Mã đối tượng</dt><dd>{row.resourceId || "—"}</dd></div>
        {row.reason && <div><dt>Lý do</dt><dd>{row.reason}</dd></div>}
      </dl>
      {changes.length === 0 ? (
        <p className="eg-muted-block">Không có trường nào thay đổi ngoài thời điểm cập nhật.</p>
      ) : (
        <div className="eg-table-wrap">
          <table className="eg-table is-compact eg-audit-diff">
            <thead>
              <tr>
                <th scope="col">Trường</th>
                {isUpdate && <th scope="col">Trước</th>}
                <th scope="col">{isUpdate ? "Sau" : "Giá trị"}</th>
              </tr>
            </thead>
            <tbody>
              {changes.map(({ field, before, after }) => (
                <tr key={field}>
                  <th scope="row">{fieldLabel(field)}</th>
                  {isUpdate && <td className="is-before">{formatAuditValue(before, field)}</td>}
                  <td>{formatAuditValue(row.afterData ? after : before, field)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

export default function IntegrityPage() {
  const [tab, setTab] = useState("log");
  const [toast, setToast] = useState(null);

  const [rows, setRows] = useState([]);
  const [resource, setResource] = useState("");
  const [nextId, setNextId] = useState(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [logLoading, setLogLoading] = useState(true);
  const [logError, setLogError] = useState("");
  const [detail, setDetail] = useState(null);
  const latestLogRequest = useRef(0);

  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [settingsError, setSettingsError] = useState("");

  const loadLogs = async (group, beforeId = null) => {
    const request = ++latestLogRequest.current;
    setLogLoading(true);
    setLogError("");
    try {
      const result = await loadAuditLog(group, beforeId);
      if (request !== latestLogRequest.current) return;
      setRows((current) => (beforeId ? [...current, ...result.data] : result.data));
      setNextId(result.nextBeforeId);
      setVisibleCount((current) => (beforeId ? current + PAGE_SIZE : PAGE_SIZE));
    } catch (error) {
      if (request === latestLogRequest.current) setLogError(error.message);
    } finally {
      if (request === latestLogRequest.current) setLogLoading(false);
    }
  };

  const loadSettings = async () => {
    setSettingsError("");
    try {
      setSettings((await loadRiskSettings()).data);
    } catch (error) {
      setSettingsError(error.message);
    }
  };

  useEffect(() => {
    void loadLogs("");
    void loadSettings();
    return () => {
      latestLogRequest.current = -1;
    };
  }, []);

  const changeResource = (value) => {
    setResource(value);
    setRows([]);
    setNextId(null);
    void loadLogs(value);
  };

  const showOlder = () => {
    if (visibleCount < rows.length) setVisibleCount((current) => current + PAGE_SIZE);
    else void loadLogs(resource, nextId);
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setSettingsError("");
    try {
      const result = await saveRiskSettings(settings);
      setSettings(result.data);
      setToast({ message: "Đã lưu ngưỡng kiểm tra giao dịch.", tone: "success" });
    } catch (error) {
      setSettingsError(error.message);
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: "createdAt",
      label: "Thời gian",
      className: "is-nowrap",
      render: (row) => formatAuditTime(row.createdAt),
    },
    {
      key: "actorId",
      label: "Người thao tác",
      className: "is-nowrap",
      render: (row) => row.actorName || row.actorId || <span className="eg-cell-none">Hệ thống</span>,
    },
    {
      key: "action",
      label: "Thao tác",
      render: (row) => {
        const { label, tone } = auditAction(row.action);
        return <span className={`eg-action-pill ${tone}`}>{label}</span>;
      },
    },
    { key: "resource", label: "Dữ liệu", render: (row) => resourceLabel(row.resource) },
    {
      key: "resourceId",
      label: "Đối tượng",
      render: (row) => {
        const name = auditObjectName(row);
        return (
          <span title={row.resourceId}>
            <span className="eg-cell-main">{name || resourceLabel(row.resource)}</span>
            {row.resourceId && <span className="eg-cell-sub">{shortId(row.resourceId)}</span>}
          </span>
        );
      },
    },
    { key: "reason", label: "Lý do", render: (row) => row.reason || <span className="eg-cell-none">—</span> },
    {
      key: "changes",
      label: "",
      className: "is-right is-nowrap",
      render: (row) => (row.beforeData || row.afterData ? (
        <button
          type="button"
          className="eg-small-btn"
          aria-label={`Xem thay đổi của ${auditObjectName(row) || row.resourceId}`}
          onClick={() => setDetail(row)}
        >
          Xem thay đổi
        </button>
      ) : null),
    },
  ];

  const hasOlder = visibleCount < rows.length || Boolean(nextId);

  return (
    <div className="eg-page">
      {toast && <Toast message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

      <div className="eg-page-title">
        <div>
          <h1>Kiểm soát giao dịch</h1>
          <p>Tra cứu ai đã thay đổi dữ liệu và đặt ngưỡng để hệ thống giữ lại giao dịch bất thường.</p>
        </div>
      </div>

      <div className="eg-tab-list" role="group" aria-label="Phần kiểm soát">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            aria-pressed={tab === id}
            className={tab === id ? "eg-tab-button is-active" : "eg-tab-button"}
            onClick={() => setTab(id)}
          >
            <Icon size={15} weight="bold" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {tab === "log" && (
        <section className="eg-card" aria-label="Nhật ký thao tác">
          <div className="eg-audit-filter">
            <label htmlFor="audit-resource">
              Nhóm dữ liệu
              <select
                id="audit-resource"
                aria-label="Nhóm dữ liệu"
                value={resource}
                onChange={(event) => changeResource(event.target.value)}
              >
                <option value="">Tất cả</option>
                {RESOURCE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
            <button
              className="eg-secondary-btn"
              type="button"
              disabled={logLoading}
              onClick={() => void loadLogs(resource)}
            >
              Làm mới
            </button>
          </div>

          {logError && (
            <div role="alert" className="eg-alert has-action">
              <span>{logError}</span>
              <button type="button" className="eg-small-btn" onClick={() => void loadLogs(resource)}>Thử lại</button>
            </div>
          )}

          <DataTable
            columns={columns}
            rows={rows.slice(0, visibleCount)}
            loading={logLoading}
            emptyText={logError ? "Chưa tải được nhật ký." : resource ? "Nhóm dữ liệu này chưa có thay đổi nào." : "Chưa có thao tác nào được ghi lại."}
          />

          {hasOlder && (
            <div className="eg-audit-more">
              <button className="eg-secondary-btn" type="button" disabled={logLoading} onClick={showOlder}>
                {logLoading ? "Đang tải…" : "Xem nhật ký cũ hơn"}
              </button>
            </div>
          )}
        </section>
      )}

      {tab === "limits" && (
        <section className="eg-card eg-limits-card" aria-label="Ngưỡng bất thường">
          <div className="eg-card-head">
            <div>
              <h2>Ngưỡng bất thường</h2>
              <p>Lượt gửi vượt ngưỡng được giữ lại chờ quản trị viên xem xét. Nhập 0 để tắt một giới hạn.</p>
            </div>
          </div>
          {settingsError && (
            <div role="alert" className="eg-alert has-action">
              <span>{settingsError}</span>
              {!settings && <button type="button" className="eg-small-btn" onClick={() => void loadSettings()}>Thử lại</button>}
            </div>
          )}
          {settings ? (
            <form className="eg-form" onSubmit={save}>
              <label className="eg-switch eg-wide-field">
                <input
                  type="checkbox"
                  checked={settings.duplicateImageEnabled}
                  onChange={(event) => setSettings((current) => ({ ...current, duplicateImageEnabled: event.target.checked }))}
                />
                Giữ lại lượt gửi dùng ảnh đã có trong giao dịch khác
              </label>
              {LIMITS.map(([key, label, step]) => (
                <label key={key} htmlFor={`limit-${key}`}>
                  {label}
                  <input
                    id={`limit-${key}`}
                    required
                    type="number"
                    min="0"
                    max="1000000"
                    step={step}
                    value={settings[key]}
                    onChange={(event) => setSettings((current) => ({ ...current, [key]: Number(event.target.value) }))}
                  />
                </label>
              ))}
              <div className="eg-form-actions eg-wide-field">
                <button className="eg-primary-btn" type="submit" disabled={saving}>
                  {saving ? "Đang lưu…" : "Lưu ngưỡng"}
                </button>
              </div>
            </form>
          ) : !settingsError ? (
            <p className="eg-muted-block">Đang tải cấu hình…</p>
          ) : null}
        </section>
      )}

      <Modal
        open={Boolean(detail)}
        title={detail ? `${auditAction(detail.action).label}: ${auditObjectName(detail) || resourceLabel(detail.resource)}` : ""}
        onClose={() => setDetail(null)}
      >
        {detail && <AuditDetail row={detail} />}
      </Modal>
    </div>
  );
}
