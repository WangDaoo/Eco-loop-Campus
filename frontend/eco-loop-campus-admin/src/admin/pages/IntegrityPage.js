import { useEffect, useState } from "react";
import DataTable from "../components/DataTable";
import {
  loadAuditLog,
  loadRiskSettings,
  saveRiskSettings,
} from "../services/supabaseStore";

const limits = [
  ["maxItemQuantity", "Số món tối đa mỗi lượt gửi"],
  ["maxKgQuantity", "Khối lượng tối đa mỗi lượt gửi (kg)"],
  ["maxGQuantity", "Khối lượng tối đa mỗi lượt gửi (g)"],
  ["maxSubmissionsPerHour", "Số lượt gửi tối đa mỗi giờ cho một người"],
];

export default function IntegrityPage() {
  const [settings, setSettings] = useState(null);
  const [rows, setRows] = useState([]);
  const [resource, setResource] = useState("");
  const [nextId, setNextId] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([loadRiskSettings(), loadAuditLog()])
      .then(([risk, audit]) => {
        if (!active) return;
        setSettings(risk.data);
        setRows(audit.data);
        setNextId(audit.nextBeforeId);
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const loadLogs = async (append = false) => {
    setBusy(true);
    try {
      const result = await loadAuditLog(resource, append ? nextId : null);
      setRows((current) =>
        append ? [...current, ...result.data] : result.data,
      );
      setNextId(result.nextBeforeId);
      setMessage("");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await saveRiskSettings(settings);
      setSettings(result.data);
      setMessage("Đã lưu ngưỡng kiểm tra giao dịch.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    {
      key: "createdAt",
      label: "Thời gian",
      render: (row) => new Date(row.createdAt).toLocaleString("vi-VN"),
    },
    {
      key: "actorId",
      label: "Người thao tác",
      render: (row) => row.actorId || "Hệ thống",
    },
    { key: "action", label: "Thao tác" },
    { key: "resource", label: "Dữ liệu" },
    { key: "resourceId", label: "Mã đối tượng" },
    { key: "reason", label: "Lý do" },
    {
      key: "changes",
      label: "Thay đổi",
      render: (row) => (
        <details>
          <summary>Xem trước và sau</summary>
          <p>Trước</p>
          <pre
            style={{
              maxWidth: 360,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {JSON.stringify(row.beforeData, null, 2)}
          </pre>
          <p>Sau</p>
          <pre
            style={{
              maxWidth: 360,
              whiteSpace: "pre-wrap",
              overflowWrap: "anywhere",
            }}
          >
            {JSON.stringify(row.afterData, null, 2)}
          </pre>
        </details>
      ),
    },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <h1>Kiểm soát giao dịch</h1>
      </div>
      {message && (
        <p role="status" className="eg-alert">
          {message}
        </p>
      )}
      <section className="eg-card">
        <div className="eg-card-head">
          <h2>Phát hiện bất thường</h2>
        </div>
        {settings ? (
          <form className="eg-form" onSubmit={save}>
            <label className="eg-switch">
              <input
                type="checkbox"
                checked={settings.duplicateImageEnabled}
                onChange={(event) =>
                  setSettings((current) => ({
                    ...current,
                    duplicateImageEnabled: event.target.checked,
                  }))
                }
              />
              Kiểm tra ảnh dùng lại giữa các giao dịch
            </label>
            <p>
              Ngưỡng bằng 0 tắt kiểm tra tương ứng. Giao dịch vượt ngưỡng được
              chuyển sang chờ admin xem xét.
            </p>
            {limits.map(([key, label]) => (
              <label key={key}>
                {label}
                <input
                  required
                  type="number"
                  min="0"
                  max="1000000"
                  step={
                    key === "maxKgQuantity" || key === "maxGQuantity"
                      ? "0.01"
                      : "1"
                  }
                  value={settings[key]}
                  onChange={(event) =>
                    setSettings((current) => ({
                      ...current,
                      [key]: Number(event.target.value),
                    }))
                  }
                />
              </label>
            ))}
            <button className="eg-primary-btn" type="submit" disabled={busy}>
              Lưu ngưỡng
            </button>
          </form>
        ) : (
          <p>Đang tải cấu hình...</p>
        )}
      </section>
      <section className="eg-card">
        <div className="eg-card-head">
          <h2>Nhật ký quản trị</h2>
        </div>
        <form
          className="eg-form eg-inline-form"
          onSubmit={(event) => {
            event.preventDefault();
            void loadLogs();
          }}
        >
          <label>
            Nhóm dữ liệu
            <select
              value={resource}
              onChange={(event) => {
                setResource(event.target.value);
                setRows([]);
                setNextId(null);
              }}
            >
              <option value="">Tất cả</option>
              <option value="users">Tài khoản</option>
              <option value="waste_types">Mức điểm loại rác</option>
              <option value="recycling_submissions">Giao dịch gửi rác</option>
              <option value="point_history">Lịch sử điểm</option>
              <option value="risk_settings">Ngưỡng kiểm tra</option>
              <option value="rewards">Kho quà</option>
              <option value="reward_redemption_batches">Đổi thưởng</option>
              <option value="settings">Cài đặt AI</option>
            </select>
          </label>
          <button className="eg-secondary-btn" type="submit" disabled={busy}>
            Tải nhật ký
          </button>
        </form>
        <DataTable
          columns={columns}
          rows={rows}
          emptyText="Chưa có nhật ký phù hợp."
        />
        {nextId && (
          <button
            className="eg-secondary-btn"
            type="button"
            disabled={busy}
            onClick={() => void loadLogs(true)}
          >
            Xem nhật ký cũ hơn
          </button>
        )}
      </section>
    </div>
  );
}
