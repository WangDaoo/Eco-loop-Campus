import { PencilSimple, Plus, Recycle, Target, Warning } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import "../styles/catalog.css";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { dailyRequest } from "../services/dailyStore";

const events = [
  ["submission_confirmed", "Đóng góp được xác nhận"],
  ["feedback_created", "Gửi phản hồi"],
  ["feedback_bin_full_resolved", "Báo trạm đầy được xử lý"],
];

// Must match missions.progress_by on the server.
const progressModes = [
  ["times", "Theo lượt", "lượt"],
  ["days", "Theo ngày (mỗi ngày tính một lần)", "ngày"],
  ["quantity", "Theo số lượng rác được xác nhận", ""],
];

function missionTargetLabel(mission, wasteTypes) {
  const target = Number(mission.target).toLocaleString("vi-VN");
  const unit =
    mission.progressBy === "times" || mission.progressBy === "days"
      ? progressModes.find(([value]) => value === mission.progressBy)[2]
      : wasteTypes.find((w) => w.id === mission.filterWasteTypeId)?.unit;
  return unit ? `${target} ${unit}` : target;
}

const emptyWaste = {
  name: "",
  unit: "món",
  pointPerUnit: 0,
  pointsEnabled: true,
  recycleMethod: "",
  status: "active",
};

const emptyMission = {
  title: "",
  description: "",
  target: 1,
  rewardPoints: 0,
  actionLabel: "Tiếp tục",
  eventType: "submission_confirmed",
  progressBy: "times",
  filterWasteTypeId: "",
  status: "active",
};

export default function CatalogPage() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState("");

  // Modal state
  const [wasteModal, setWasteModal] = useState({ open: false });
  const [missionModal, setMissionModal] = useState({ open: false });

  // Form state
  const [wasteForm, setWasteForm] = useState(emptyWaste);
  const [missionForm, setMissionForm] = useState(emptyMission);

  const notify = (message, tone = "success") => setToast({ message, tone });

  const loadData = () =>
    dailyRequest("/catalog")
      .then((r) => setData(r.data))
      .catch((e) => setLoadError(e.message));

  useEffect(() => {
    let active = true;
    dailyRequest("/catalog")
      .then((r) => { if (active) setData(r.data); })
      .catch((e) => { if (active) setLoadError(e.message); });
    return () => { active = false; };
  }, []);

  const save = async (resource, value) => {
    setBusy(true);
    try {
      await dailyRequest(`/catalog/${resource}`, value);
      setData((await dailyRequest("/catalog")).data);
    } finally {
      setBusy(false);
    }
  };

  const openWasteModal = (item = null) => {
    setWasteForm(item ? { ...item } : { ...emptyWaste });
    setWasteModal({ open: true, item });
  };

  const openMissionModal = (item = null) => {
    setMissionForm(item ? { ...item } : { ...emptyMission });
    setMissionModal({ open: true, item });
  };

  const handleWasteSave = async (e) => {
    e.preventDefault();
    try {
      await save("waste-types", wasteForm);
      setWasteModal({ open: false });
      notify(wasteForm.id ? "Đã cập nhật loại rác." : "Đã thêm loại rác.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleMissionSave = async (e) => {
    e.preventDefault();
    try {
      await save("missions", missionForm);
      setMissionModal({ open: false });
      notify(missionForm.id ? "Đã cập nhật nhiệm vụ." : "Đã thêm nhiệm vụ.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Loại rác và nhiệm vụ</h1>
          <p>Quản lý danh mục sử dụng trong app. Mức điểm mới áp dụng cho lượt gửi mới.</p>
        </div>
      </div>

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}

      {loadError && (
        <div className="eg-alert has-action" role="alert">
          <span>{loadError}</span>
          <button
            type="button"
            className="eg-small-btn"
            onClick={() => { setLoadError(""); loadData(); }}
          >
            Thử lại
          </button>
        </div>
      )}

      {!data && !loadError && (
        <div className="eg-card">
          <p className="eg-muted-block">Đang tải danh mục…</p>
        </div>
      )}

      {data && (
        <div className="eg-stack">
          {/* ───── Loại rác ───── */}
          <div className="eg-card">
            <div className="eg-card-head compact">
              <div>
                <h2>Loại rác</h2>
                <p>Các loại vật liệu sinh viên có thể mang đến trạm thu gom.</p>
              </div>
              <div className="eg-page-actions">
                <button
                  type="button"
                  className="eg-primary-btn"
                  onClick={() => openWasteModal()}
                >
                  <Plus size={16} aria-hidden="true" />
                  Thêm loại rác
                </button>
              </div>
            </div>

            {data.wasteTypes.length === 0 ? (
              <div className="eg-empty">
                <Recycle size={32} weight="thin" aria-hidden="true" />
                <strong>Chưa có loại rác nào</strong>
                <p>Thêm loại rác để sinh viên có thể ghi nhận đóng góp.</p>
              </div>
            ) : (
              <DataTable
                columns={[
                  {
                    key: "name",
                    label: "Tên loại rác",
                    render: (w) => (
                      <span>
                        <span className="eg-cell-main">{w.name}</span>
                        {w.recycleMethod && (
                          <span className="eg-cell-sub">{w.recycleMethod.slice(0, 60)}{w.recycleMethod.length > 60 ? "…" : ""}</span>
                        )}
                      </span>
                    ),
                  },
                  { key: "unit", label: "Đơn vị" },
                  {
                    key: "pointPerUnit",
                    label: "Điểm/đơn vị",
                    className: "is-right",
                    render: (w) =>
                      w.pointsEnabled ? (
                        <span style={{ fontWeight: 600 }}>{w.pointPerUnit}</span>
                      ) : (
                        <span style={{ color: "var(--eg-ink-3)" }}>Không tính điểm</span>
                      ),
                  },
                  {
                    key: "status",
                    label: "Trạng thái",
                    render: (w) => (
                      <StatusBadge status={w.status === "active" ? "active" : "inactive"}>
                        {w.status === "active" ? "Đang dùng" : "Tạm ngừng"}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "actions",
                    label: "",
                    className: "is-nowrap",
                    render: (w) => (
                      <button
                        type="button"
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => openWasteModal(w)}
                        aria-label={`Sửa ${w.name}`}
                      >
                        <PencilSimple size={13} aria-hidden="true" />
                        Sửa
                      </button>
                    ),
                  },
                ]}
                rows={data.wasteTypes}
                emptyText="Chưa có loại rác nào."
              />
            )}
          </div>

          {/* ───── Nhiệm vụ ───── */}
          <div className="eg-card">
            <div className="eg-card-head compact">
              <div>
                <h2>Nhiệm vụ</h2>
                <p>Thử thách định kỳ giúp sinh viên tích điểm thưởng.</p>
              </div>
              <div className="eg-page-actions">
                <button
                  type="button"
                  className="eg-primary-btn"
                  onClick={() => openMissionModal()}
                >
                  <Plus size={16} aria-hidden="true" />
                  Thêm nhiệm vụ
                </button>
              </div>
            </div>

            {data.missions.length === 0 ? (
              <div className="eg-empty">
                <Target size={32} weight="thin" aria-hidden="true" />
                <strong>Chưa có nhiệm vụ nào</strong>
                <p>Tạo nhiệm vụ để khuyến khích sinh viên hoạt động tích cực.</p>
              </div>
            ) : (
              <DataTable
                columns={[
                  {
                    key: "title",
                    label: "Tên nhiệm vụ",
                    render: (m) => (
                      <span>
                        <span className="eg-cell-main">{m.title}</span>
                        {m.description && (
                          <span className="eg-cell-sub">
                            {m.description.slice(0, 60)}{m.description.length > 60 ? "…" : ""}
                          </span>
                        )}
                      </span>
                    ),
                  },
                  {
                    key: "eventType",
                    label: "Hoạt động",
                    render: (m) =>
                      events.find(([v]) => v === m.eventType)?.[1] || m.eventType,
                  },
                  {
                    key: "target",
                    label: "Mục tiêu",
                    className: "is-right is-nowrap",
                    render: (m) => missionTargetLabel(m, data.wasteTypes),
                  },
                  {
                    key: "rewardPoints",
                    label: "Điểm thưởng",
                    className: "is-right",
                    render: (m) => (
                      <span style={{ fontWeight: 600 }}>{m.rewardPoints}</span>
                    ),
                  },
                  {
                    key: "status",
                    label: "Trạng thái",
                    render: (m) => (
                      <StatusBadge status={m.status === "active" ? "active" : "inactive"}>
                        {m.status === "active" ? "Đang dùng" : "Tạm ngừng"}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "actions",
                    label: "",
                    className: "is-nowrap",
                    render: (m) => (
                      <button
                        type="button"
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => openMissionModal(m)}
                        aria-label={`Sửa ${m.title}`}
                      >
                        <PencilSimple size={13} aria-hidden="true" />
                        Sửa
                      </button>
                    ),
                  },
                ]}
                rows={data.missions}
                emptyText="Chưa có nhiệm vụ nào."
              />
            )}
          </div>
        </div>
      )}

      {/* ═══ Modal: Thêm / sửa loại rác ═══ */}
      <Modal
        open={wasteModal.open}
        title={wasteForm.id ? "Sửa loại rác" : "Thêm loại rác"}
        onClose={() => setWasteModal({ open: false })}
      >
        <form className="eg-form is-single" onSubmit={handleWasteSave}>
          <fieldset disabled={busy} style={{ display: "contents" }}>
            <legend style={{ display: "none" }}>{wasteForm.id ? "Sửa loại rác" : "Thêm loại rác"}</legend>
            <label>
              Tên
              <input
                required
                maxLength={200}
                value={wasteForm.name}
                onChange={(e) => setWasteForm({ ...wasteForm, name: e.target.value })}
              />
            </label>
            <label>
              Đơn vị
              <input
                required
                maxLength={32}
                value={wasteForm.unit}
                onChange={(e) => setWasteForm({ ...wasteForm, unit: e.target.value })}
              />
            </label>
            <label>
              Điểm mỗi đơn vị
              <input
                required
                type="number"
                min="0"
                max="1000000"
                step="1"
                value={wasteForm.pointPerUnit}
                onChange={(e) =>
                  setWasteForm({ ...wasteForm, pointPerUnit: Number(e.target.value) })
                }
              />
            </label>
            <label className="eg-check">
              <input
                type="checkbox"
                checked={wasteForm.pointsEnabled}
                onChange={(e) =>
                  setWasteForm({ ...wasteForm, pointsEnabled: e.target.checked })
                }
              />
              Tính điểm cho loại rác này
            </label>
            <label>
              Hướng dẫn tái chế
              <textarea
                maxLength={2000}
                value={wasteForm.recycleMethod}
                onChange={(e) =>
                  setWasteForm({ ...wasteForm, recycleMethod: e.target.value })
                }
              />
            </label>
            <label>
              Trạng thái
              <select
                value={wasteForm.status}
                onChange={(e) => setWasteForm({ ...wasteForm, status: e.target.value })}
              >
                <option value="active">Đang dùng</option>
                <option value="inactive">Tạm ngừng</option>
              </select>
            </label>
          </fieldset>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setWasteModal({ open: false })}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Lưu loại rác
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Thêm / sửa nhiệm vụ ═══ */}
      <Modal
        open={missionModal.open}
        title={missionForm.id ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ"}
        onClose={() => setMissionModal({ open: false })}
      >
        <form className="eg-form is-single" onSubmit={handleMissionSave}>
          <fieldset
            disabled={busy}
            style={{ display: "grid", gap: 14, border: 0, padding: 0, margin: 0 }}
          >
            <legend
              style={{
                position: "absolute",
                width: 1,
                height: 1,
                overflow: "hidden",
                clip: "rect(0,0,0,0)",
                whiteSpace: "nowrap",
              }}
            >
              {missionForm.id ? "Sửa nhiệm vụ" : "Thêm nhiệm vụ"}
            </legend>
            {missionForm.hasProgress && (
              <div className="eg-lock-notice">
                <Warning size={16} aria-hidden="true" />
                Nhiệm vụ đã có người tham gia. Điều kiện và điểm thưởng được giữ nguyên; chỉ có thể đổi tiêu đề, mô tả và trạng thái.
              </div>
            )}
            <label>
              Tiêu đề
              <input
                required
                maxLength={200}
                value={missionForm.title}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, title: e.target.value })
                }
              />
            </label>
            <label>
              Mô tả
              <textarea
                maxLength={2000}
                value={missionForm.description}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, description: e.target.value })
                }
              />
            </label>
            <label>
              Hoạt động
              <select
                disabled={missionForm.hasProgress}
                value={missionForm.eventType}
                onChange={(e) =>
                  setMissionForm({
                    ...missionForm,
                    eventType: e.target.value,
                    filterWasteTypeId:
                      e.target.value === "submission_confirmed"
                        ? missionForm.filterWasteTypeId
                        : "",
                    progressBy:
                      e.target.value !== "submission_confirmed" &&
                      missionForm.progressBy === "quantity"
                        ? "times"
                        : missionForm.progressBy,
                  })
                }
              >
                {events.map(([v, l]) => (
                  <option key={v} value={v}>{l}</option>
                ))}
              </select>
            </label>
            <label>
              Loại rác
              <select
                disabled={
                  missionForm.hasProgress ||
                  missionForm.eventType !== "submission_confirmed"
                }
                value={missionForm.filterWasteTypeId || ""}
                aria-describedby="mission-filter-help"
                onChange={(e) =>
                  setMissionForm({ ...missionForm, filterWasteTypeId: e.target.value })
                }
              >
                <option value="">Tất cả</option>
                {data &&
                  data.wasteTypes.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
              </select>
              <small id="mission-filter-help">
                Bộ lọc chỉ áp dụng cho nhiệm vụ đóng góp được xác nhận.
              </small>
            </label>
            <label>
              Cách tính
              <select
                disabled={missionForm.hasProgress}
                value={missionForm.progressBy || "quantity"}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, progressBy: e.target.value })
                }
              >
                {progressModes
                  .filter(
                    ([v]) =>
                      v !== "quantity" ||
                      missionForm.eventType === "submission_confirmed" ||
                      missionForm.progressBy === "quantity",
                  )
                  .map(([v, l]) => (
                    <option key={v} value={v}>{l}</option>
                  ))}
              </select>
            </label>
            <label>
              Mục tiêu
              <input
                disabled={missionForm.hasProgress}
                required
                type="number"
                min="1"
                max="1000000"
                step="1"
                value={missionForm.target}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, target: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Điểm thưởng
              <input
                disabled={missionForm.hasProgress}
                required
                type="number"
                min="0"
                max="1000000"
                step="1"
                value={missionForm.rewardPoints}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, rewardPoints: Number(e.target.value) })
                }
              />
            </label>
            <label>
              Trạng thái
              <select
                value={missionForm.status}
                onChange={(e) =>
                  setMissionForm({ ...missionForm, status: e.target.value })
                }
              >
                <option value="active">Đang dùng</option>
                <option value="inactive">Tạm ngừng</option>
              </select>
            </label>
          </fieldset>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setMissionModal({ open: false })}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Lưu nhiệm vụ
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
