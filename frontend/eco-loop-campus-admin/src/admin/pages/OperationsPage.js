import { useEffect, useRef, useState } from "react";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { listBins, listUsers } from "../services/supabaseStore";
import {
  loadOperations,
  saveOperation,
  transitionOperation,
} from "../services/operationsStore";
import "../styles/operations.css";

const statusLabels = {
  scheduled: "Đã phân công",
  checked_in: "Đang trực",
  completed: "Hoàn tất",
  cancelled: "Đã hủy",
  in_progress: "Đang thực hiện",
  draft: "Nháp",
  dispatched: "Đã giao",
  received: "Đã nhận",
};

const showNumber = (value) =>
  Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 3 });

const showTime = (value) =>
  value
    ? new Date(value).toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

function localTime(offsetHours = 0) {
  const date = new Date(Date.now() + offsetHours * 3600000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

const emptyShift = () => ({
  volunteerId: "",
  binId: "",
  startsAt: localTime(),
  endsAt: localTime(2),
  note: "",
});

const emptyTask = () => ({
  assignedTo: "",
  binId: "",
  taskType: "collection",
  dueAt: localTime(2),
  note: "",
});

const emptyPartner = () => ({
  name: "",
  contactName: "",
  email: "",
  phone: "",
  status: "active",
});

export default function OperationsPage() {
  const [tab, setTab] = useState("shifts");
  const [data, setData] = useState({
    dutyShifts: [],
    collectionTasks: [],
    collectionItems: [],
    partners: [],
    batches: [],
  });
  const [users, setUsers] = useState([]);
  const [bins, setBins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null); // { message, tone }
  const [busy, setBusy] = useState(false);

  const [shift, setShift] = useState(emptyShift);
  const [task, setTask] = useState(emptyTask);
  const [partner, setPartner] = useState(emptyPartner);
  const [partnerId, setPartnerId] = useState("");
  const [weights, setWeights] = useState({});
  const [batchNote, setBatchNote] = useState("");
  const [handoverLink, setHandoverLink] = useState(null); // { batchId, url }
  const linkRef = useRef(null);

  // Modal xác nhận hành động (thay thế window.prompt)
  const [confirmModal, setConfirmModal] = useState(null);
  // { resource, row, action, title, promptLabel, note }

  useEffect(() => {
    let active = true;
    setLoading(true);
    Promise.all([loadOperations(), listUsers(), listBins()])
      .then(([operations, people, stations]) => {
        if (!active) return;
        setData(operations.data);
        setUsers(people.data);
        setBins(stations.data);
        setLoading(false);
        if (people.error || stations.error)
          setToast({
            message: "Không tải được người phụ trách hoặc trạm.",
            tone: "danger",
          });
      })
      .catch((error) => {
        if (active) {
          setLoading(false);
          setToast({ message: error.message, tone: "danger" });
        }
      });
    const timer = setInterval(() => {
      loadOperations()
        .then((result) => {
          if (active) setData(result.data);
        })
        .catch((error) => {
          if (active)
            setToast({ message: error.message, tone: "danger" });
        });
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const run = async (action, message) => {
    setBusy(true);
    try {
      await action();
      setData((await loadOperations()).data);
      setToast({ message, tone: "success" });
    } catch (error) {
      setToast({ message: error.message, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const update = (setter, key, value) =>
    setter((current) => ({ ...current, [key]: value }));

  const operatorOptions = users.filter(
    (user) =>
      user.status === "active" && ["volunteer", "admin"].includes(user.role),
  );

  const binOptions = (
    <>
      <option value="">Chọn trạm</option>
      {bins.map((bin) => (
        <option key={bin.id} value={bin.id}>
          {bin.name}
        </option>
      ))}
    </>
  );

  // Mở modal xác nhận cho hành động cần ghi chú (hoàn tất, hủy)
  const startAct = (resource, row, action) => {
    if (!["complete", "cancel"].includes(action)) {
      void run(
        () => transitionOperation(resource, row.id, action, ""),
        "Đã bắt đầu công việc.",
      );
      return;
    }
    const isComplete = action === "complete";
    setConfirmModal({
      resource,
      row,
      action,
      title: isComplete
        ? "Hoàn tất công việc"
        : resource === "shifts"
          ? "Hủy ca trực"
          : resource === "batches"
            ? "Hủy lô bàn giao"
            : "Hủy phiếu công việc",
      promptLabel: isComplete ? "Kết quả xử lý" : "Lý do hủy",
      note: "",
    });
  };

  const submitConfirm = () => {
    const { resource, row, action, note } = confirmModal;
    setConfirmModal(null);
    void run(
      () => transitionOperation(resource, row.id, action, note),
      action === "complete"
        ? "Đã hoàn tất công việc."
        : {
            shifts: "Đã hủy ca trực.",
            tasks: "Đã hủy phiếu công việc.",
            batches: "Đã hủy lô bàn giao.",
          }[resource],
    );
  };

  const dispatch = (batch) =>
    void run(async () => {
      const result = await transitionOperation("batches", batch.id, "dispatch");
      setHandoverLink({
        batchId: batch.id,
        url: `${window.location.origin}${window.location.pathname}#/handover/${result.partnerToken}`,
      });
    }, "Đã tạo liên kết xác nhận. Gửi liên kết này cho đơn vị tái chế.");

  const copyHandoverLink = async () => {
    try {
      await navigator.clipboard.writeText(handoverLink.url);
      setToast({ message: "Đã sao chép liên kết.", tone: "success" });
    } catch {
      // Trình duyệt chặn bộ nhớ tạm khi trang không chạy qua HTTPS.
      linkRef.current?.select();
      setToast({
        message: "Trình duyệt không cho sao chép tự động. Nhấn Ctrl+C để sao chép liên kết đang chọn.",
        tone: "danger",
      });
    }
  };

  return (
    <div className="eg-page">
      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}

      {/* Modal xác nhận hành động */}
      {confirmModal && (
        <Modal
          open
          title={confirmModal.title}
          onClose={() => setConfirmModal(null)}
        >
          <form
            className="eg-form is-single"
            onSubmit={(event) => {
              event.preventDefault();
              submitConfirm();
            }}
          >
            <label>
              {confirmModal.promptLabel}
              <textarea
                required
                maxLength={2000}
                value={confirmModal.note}
                rows={3}
                onChange={(event) =>
                  setConfirmModal((m) => ({ ...m, note: event.target.value }))
                }
                autoFocus
              />
            </label>
            <div className="eg-form-actions">
              <button
                type="button"
                className="eg-secondary-btn"
                onClick={() => setConfirmModal(null)}
              >
                Bỏ qua
              </button>
              <button
                type="submit"
                className={
                  confirmModal.action === "cancel"
                    ? "eg-danger-btn"
                    : "eg-primary-btn"
                }
                disabled={busy}
              >
                {confirmModal.action === "cancel" ? "Xác nhận hủy" : "Hoàn tất"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      <div className="eg-page-title">
        <div>
          <h1>Vận hành tại trường</h1>
          <p className="eg-page-title-sub">
            Quản lý ca trực, phiếu thu gom, đơn vị tái chế và lô bàn giao.
          </p>
        </div>
      </div>

      <nav className="eg-tab-list" aria-label="Nhóm vận hành">
        {[
          ["shifts", "Ca trực"],
          ["tasks", "Thu gom và bảo trì"],
          ["partners", "Đơn vị tái chế"],
          ["batches", "Lô bàn giao"],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`eg-tab-button ${tab === id ? "is-active" : ""}`}
            aria-pressed={tab === id}
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </nav>

      {/* ---- Tab: Ca trực ---- */}
      {tab === "shifts" && (
        <div className="eg-tab-panel eg-split">
          {/* Bảng danh sách ca trực bên trái */}
          <section className="eg-card">
            <h2>Danh sách ca trực</h2>
            {loading ? (
              <p className="eg-cell-none" style={{ padding: "24px 0" }}>
                Đang tải dữ liệu…
              </p>
            ) : (
              <DataTable
                rows={data.dutyShifts}
                emptyText="Chưa có ca trực nào được phân công."
                columns={[
                  {
                    key: "volunteer",
                    label: "Người trực / Trạm",
                    render: (row) => (
                      <>
                        <span className="eg-cell-main">{row.volunteerName}</span>
                        <span className="eg-cell-sub">{row.binName}</span>
                      </>
                    ),
                  },
                  {
                    key: "time",
                    label: "Thời gian",
                    render: (row) => (
                      <>
                        <span className="eg-cell-main">
                          {showTime(row.startsAt)}
                        </span>
                        <span className="eg-cell-sub">
                          Kết thúc {showTime(row.endsAt)}
                        </span>
                      </>
                    ),
                  },
                  {
                    key: "status",
                    label: "Trạng thái",
                    render: (row) => (
                      <StatusBadge status={row.status}>
                        {statusLabels[row.status]}
                      </StatusBadge>
                    ),
                  },
                  { key: "note", label: "Ghi chú" },
                  {
                    key: "actions",
                    label: "",
                    render: (row) =>
                      ["scheduled", "checked_in"].includes(row.status) && (
                        <button
                          type="button"
                          className="eg-small-btn danger"
                          aria-label={`Hủy ca của ${row.volunteerName}`}
                          disabled={busy}
                          onClick={() => startAct("shifts", row, "cancel")}
                        >
                          Hủy ca
                        </button>
                      ),
                  },
                ]}
              />
            )}
          </section>

          {/* Form phân công ca trực bên phải */}
          <section className="eg-card">
            <h2>Phân công ca trực</h2>
            <form
              className="eg-form is-single"
              style={{ marginTop: 14 }}
              onSubmit={(event) => {
                event.preventDefault();
                if (shift.endsAt && new Date(shift.endsAt) <= new Date()) {
                  setToast({ message: "Ca trực này đã kết thúc. Hãy chọn thời gian kết thúc ở tương lai.", tone: "danger" });
                  return;
                }
                void run(async () => {
                  await saveOperation("shifts", {
                    ...shift,
                    startsAt: new Date(shift.startsAt).toISOString(),
                    endsAt: new Date(shift.endsAt).toISOString(),
                  });
                  setShift(emptyShift());
                }, "Đã phân công ca trực.");
              }}
            >
              <label>
                Tình nguyện viên
                <select
                  required
                  value={shift.volunteerId}
                  onChange={(event) =>
                    update(setShift, "volunteerId", event.target.value)
                  }
                >
                  <option value="">Chọn người trực</option>
                  {operatorOptions
                    .filter((user) => user.role === "volunteer")
                    .map((user) => (
                      <option key={user.id} value={user.id}>
                        {user.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Trạm trực
                <select
                  required
                  value={shift.binId}
                  onChange={(event) =>
                    update(setShift, "binId", event.target.value)
                  }
                >
                  {binOptions}
                </select>
              </label>
              <label>
                Bắt đầu
                <input
                  required
                  type="datetime-local"
                  value={shift.startsAt}
                  onChange={(event) =>
                    update(setShift, "startsAt", event.target.value)
                  }
                />
              </label>
              <label>
                Kết thúc
                <input
                  required
                  type="datetime-local"
                  value={shift.endsAt}
                  onChange={(event) =>
                    update(setShift, "endsAt", event.target.value)
                  }
                />
              </label>
              <label>
                Ghi chú ca
                <input
                  maxLength={2000}
                  value={shift.note}
                  onChange={(event) =>
                    update(setShift, "note", event.target.value)
                  }
                />
              </label>
              <div className="eg-form-actions">
                <button
                  className="eg-primary-btn"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? "Đang lưu…" : "Phân công"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ---- Tab: Thu gom và bảo trì ---- */}
      {tab === "tasks" && (
        <div className="eg-tab-panel eg-split">
          {/* Bảng danh sách phiếu */}
          <section className="eg-card">
            <h2>Phiếu công việc</h2>
            {loading ? (
              <p className="eg-cell-none" style={{ padding: "24px 0" }}>
                Đang tải dữ liệu…
              </p>
            ) : (
              <DataTable
                rows={data.collectionTasks}
                emptyText="Chưa có phiếu công việc nào."
                columns={[
                  {
                    key: "info",
                    label: "Trạm / Phụ trách",
                    render: (row) => (
                      <>
                        <span className="eg-cell-main">{row.binName}</span>
                        <span className="eg-cell-sub">{row.assigneeName}</span>
                      </>
                    ),
                  },
                  {
                    key: "type",
                    label: "Công việc",
                    render: (row) =>
                      row.taskType === "collection" ? "Thu gom" : "Bảo trì",
                  },
                  {
                    key: "dueAt",
                    label: "Hạn",
                    render: (row) => showTime(row.dueAt),
                    className: "is-nowrap",
                  },
                  {
                    key: "status",
                    label: "Trạng thái",
                    render: (row) => (
                      <StatusBadge status={row.status}>
                        {statusLabels[row.status]}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "result",
                    label: "Kết quả",
                    render: (row) => row.completionNote || row.note || "—",
                  },
                  {
                    key: "actions",
                    label: "",
                    render: (row) => (
                      <div className="eg-table-actions">
                        {row.status === "scheduled" && (
                          <button
                            className="eg-small-btn"
                            disabled={busy}
                            onClick={() => startAct("tasks", row, "start")}
                          >
                            Bắt đầu
                          </button>
                        )}
                        {row.status === "in_progress" && (
                          <button
                            className="eg-small-btn success"
                            disabled={busy}
                            onClick={() => startAct("tasks", row, "complete")}
                          >
                            Hoàn tất
                          </button>
                        )}
                        {["scheduled", "in_progress"].includes(row.status) && (
                          <button
                            className="eg-small-btn danger"
                            disabled={busy}
                            onClick={() => startAct("tasks", row, "cancel")}
                          >
                            Hủy
                          </button>
                        )}
                      </div>
                    ),
                  },
                ]}
              />
            )}
          </section>

          {/* Form giao việc */}
          <section className="eg-card">
            <h2>Giao việc mới</h2>
            <form
              className="eg-form is-single"
              style={{ marginTop: 14 }}
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await saveOperation("tasks", {
                    ...task,
                    dueAt: new Date(task.dueAt).toISOString(),
                  });
                  setTask(emptyTask());
                }, "Đã giao công việc.");
              }}
            >
              <label>
                Trạm xử lý
                <select
                  required
                  value={task.binId}
                  onChange={(event) =>
                    update(setTask, "binId", event.target.value)
                  }
                >
                  {binOptions}
                </select>
              </label>
              <label>
                Người phụ trách
                <select
                  required
                  value={task.assignedTo}
                  onChange={(event) =>
                    update(setTask, "assignedTo", event.target.value)
                  }
                >
                  <option value="">Chọn người phụ trách</option>
                  {operatorOptions.map((user) => (
                    <option key={user.id} value={user.id}>
                      {user.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Loại công việc
                <select
                  value={task.taskType}
                  onChange={(event) =>
                    update(setTask, "taskType", event.target.value)
                  }
                >
                  <option value="collection">Thu gom</option>
                  <option value="maintenance">Bảo trì</option>
                </select>
              </label>
              <label>
                Hạn xử lý
                <input
                  required
                  type="datetime-local"
                  value={task.dueAt}
                  onChange={(event) =>
                    update(setTask, "dueAt", event.target.value)
                  }
                />
              </label>
              <label>
                Nội dung công việc
                <input
                  required
                  maxLength={2000}
                  value={task.note}
                  onChange={(event) =>
                    update(setTask, "note", event.target.value)
                  }
                />
              </label>
              <div className="eg-form-actions">
                <button
                  className="eg-primary-btn"
                  disabled={busy}
                  type="submit"
                >
                  {busy ? "Đang lưu…" : "Giao công việc"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ---- Tab: Đơn vị tái chế ---- */}
      {tab === "partners" && (
        <div className="eg-tab-panel eg-split">
          {/* Bảng đơn vị */}
          <section className="eg-card">
            <h2>Danh sách đơn vị tái chế</h2>
            {loading ? (
              <p className="eg-cell-none" style={{ padding: "24px 0" }}>
                Đang tải dữ liệu…
              </p>
            ) : (
              <DataTable
                rows={data.partners}
                emptyText="Chưa có đơn vị tái chế nào. Thêm đơn vị ở bên phải."
                columns={[
                  {
                    key: "name",
                    label: "Đơn vị / Đầu mối",
                    render: (row) => (
                      <>
                        <span className="eg-cell-main">{row.name}</span>
                        <span className="eg-cell-sub">{row.contactName}</span>
                      </>
                    ),
                  },
                  {
                    key: "contact",
                    label: "Liên hệ",
                    render: (row) => (
                      <>
                        {row.email && (
                          <span className="eg-cell-main">{row.email}</span>
                        )}
                        {row.phone && (
                          <span className="eg-cell-sub">{row.phone}</span>
                        )}
                        {!row.email && !row.phone && <span className="eg-cell-none">—</span>}
                      </>
                    ),
                  },
                  {
                    key: "status",
                    label: "Trạng thái",
                    render: (row) => (
                      <StatusBadge status={row.status === "active" ? "active" : "cancelled"}>
                        {row.status === "active" ? "Hoạt động" : "Tạm ngừng"}
                      </StatusBadge>
                    ),
                  },
                  {
                    key: "edit",
                    label: "",
                    render: (row) => (
                      <button
                        type="button"
                        className="eg-small-btn"
                        onClick={() => setPartner(row)}
                      >
                        Sửa
                      </button>
                    ),
                  },
                ]}
              />
            )}
          </section>

          {/* Form thêm / cập nhật đơn vị */}
          <section className="eg-card">
            <h2>
              {partner.id ? "Cập nhật đơn vị" : "Thêm đơn vị tái chế"}
            </h2>
            <form
              className="eg-form is-single"
              style={{ marginTop: 14 }}
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await saveOperation("partners", partner);
                  setPartner(emptyPartner());
                }, partner.id ? "Đã cập nhật đơn vị tái chế." : "Đã thêm đơn vị tái chế.");
              }}
            >
              <label>
                Tên đơn vị
                <input
                  required
                  maxLength={2000}
                  value={partner.name}
                  onChange={(event) =>
                    update(setPartner, "name", event.target.value)
                  }
                />
              </label>
              <label>
                Đầu mối liên hệ
                <input
                  value={partner.contactName || ""}
                  onChange={(event) =>
                    update(setPartner, "contactName", event.target.value)
                  }
                />
              </label>
              <label>
                Email
                <input
                  type="email"
                  value={partner.email || ""}
                  onChange={(event) =>
                    update(setPartner, "email", event.target.value)
                  }
                />
              </label>
              <label>
                Điện thoại
                <input
                  value={partner.phone || ""}
                  onChange={(event) =>
                    update(setPartner, "phone", event.target.value)
                  }
                />
              </label>
              <label>
                Trạng thái
                <select
                  value={partner.status}
                  onChange={(event) =>
                    update(setPartner, "status", event.target.value)
                  }
                >
                  <option value="active">Hoạt động</option>
                  <option value="inactive">Tạm ngừng</option>
                </select>
              </label>
              <div className="eg-form-actions">
                {partner.id && (
                  <button
                    type="button"
                    className="eg-secondary-btn"
                    onClick={() => setPartner(emptyPartner())}
                  >
                    Hủy sửa
                  </button>
                )}
                <button
                  type="submit"
                  className="eg-primary-btn"
                  disabled={busy}
                >
                  {busy ? "Đang lưu…" : partner.id ? "Cập nhật" : "Lưu đơn vị"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* ---- Tab: Lô bàn giao ---- */}
      {tab === "batches" && (
        <div className="eg-tab-panel">
          <section className="eg-card">
            <h2>Tạo lô bàn giao</h2>
            <form
              className="eg-form"
              style={{ marginTop: 14 }}
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  await saveOperation("batches", {
                    partnerId,
                    note: batchNote,
                    items: Object.entries(weights).map(
                      ([collectionItemId, weight]) => ({
                        collectionItemId,
                        sentWeightKg: Number(weight),
                      }),
                    ),
                  });
                  setWeights({});
                  setBatchNote("");
                }, "Đã tạo lô bàn giao.");
              }}
            >
              <label>
                Đơn vị nhận
                <select
                  required
                  value={partnerId}
                  onChange={(event) => setPartnerId(event.target.value)}
                >
                  <option value="">Chọn đơn vị</option>
                  {data.partners
                    .filter((row) => row.status === "active")
                    .map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Ghi chú bàn giao
                <input
                  value={batchNote}
                  onChange={(event) => setBatchNote(event.target.value)}
                />
              </label>
              <div className="eg-wide-field">
                {loading ? (
                  <p className="eg-cell-none">Đang tải vật liệu…</p>
                ) : (
                  <DataTable
                    rows={data.collectionItems}
                    emptyText="Chưa có vật liệu thu gom chờ bàn giao."
                    columns={[
                      {
                        key: "select",
                        label: "Chọn",
                        render: (row) => (
                          <input
                            aria-label={`Chọn vật liệu ${row.id}`}
                            type="checkbox"
                            checked={Object.hasOwn(weights, row.id)}
                            onChange={(event) =>
                              setWeights((current) => {
                                const next = { ...current };
                                // Vật liệu đếm bằng kg thì khối lượng đã biết sẵn.
                                if (event.target.checked)
                                  next[row.id] =
                                    row.unit === "kg" ? String(Number(row.quantity)) : "";
                                else delete next[row.id];
                                return next;
                              })
                            }
                          />
                        ),
                      },
                      {
                        key: "material",
                        label: "Vật liệu / Trạm",
                        render: (row) => (
                          <>
                            <span className="eg-cell-main">
                              {row.wasteTypeName}
                            </span>
                            <span className="eg-cell-sub">{row.binName}</span>
                          </>
                        ),
                      },
                      {
                        key: "quantity",
                        label: "Số lượng",
                        render: (row) => `${showNumber(row.quantity)} ${row.unit}`,
                        className: "is-right is-nowrap",
                      },
                      {
                        key: "collectedAt",
                        label: "Thu gom lúc",
                        render: (row) => showTime(row.collectedAt),
                        className: "is-nowrap",
                      },
                      {
                        key: "weight",
                        label: "Khối lượng (kg)",
                        render: (row) =>
                          Object.hasOwn(weights, row.id) && (
                            <input
                              aria-label={`Khối lượng ${row.id}`}
                              type="number"
                              min="0.001"
                              step="0.001"
                              max="1000000000"
                              required
                              value={weights[row.id]}
                              onChange={(event) =>
                                setWeights((current) => ({
                                  ...current,
                                  [row.id]: event.target.value,
                                }))
                              }
                            />
                          ),
                      },
                    ]}
                  />
                )}
              </div>
              <div className="eg-form-actions">
                {Object.keys(weights).length > 0 && (
                  <button
                    type="button"
                    className="eg-secondary-btn"
                    disabled={busy}
                    onClick={() => setWeights({})}
                  >
                    Bỏ chọn tất cả
                  </button>
                )}
                <button
                  type="submit"
                  className="eg-primary-btn"
                  disabled={busy || Object.keys(weights).length === 0}
                >
                  {busy ? "Đang tạo…" : "Tạo lô"}
                </button>
              </div>
            </form>
          </section>

          {/* Danh sách lô */}
          {loading ? (
            <section className="eg-card">
              <p className="eg-cell-none">Đang tải lô bàn giao…</p>
            </section>
          ) : data.batches.length === 0 ? (
            <section className="eg-card">
              <div className="eg-empty">
                <strong>Chưa có lô bàn giao</strong>
                <span>Tạo lô ở trên để bắt đầu giao vật liệu cho đơn vị tái chế.</span>
              </div>
            </section>
          ) : (
            data.batches.map((batch) => (
              <section key={batch.id} className="eg-card">
                <div className="eg-batch-header">
                  <div>
                    <h2>
                      {batch.partnerName}
                    </h2>
                    <p className="eg-batch-meta">
                      <StatusBadge status={batch.status}>
                        {statusLabels[batch.status]}
                      </StatusBadge>
                      {" · "}Tạo {showTime(batch.createdAt)}
                      {batch.dispatchedAt &&
                        ` · Giao ${showTime(batch.dispatchedAt)}`}
                    </p>
                    {batch.note && (
                      <p className="eg-batch-meta">{batch.note}</p>
                    )}
                  </div>
                  {["draft", "dispatched"].includes(batch.status) && (
                    <div className="eg-batch-actions">
                      <button
                        className={
                          batch.status === "draft"
                            ? "eg-primary-btn"
                            : "eg-secondary-btn"
                        }
                        disabled={busy}
                        onClick={() => dispatch(batch)}
                      >
                        {batch.status === "draft"
                          ? "Ghi nhận giao và tạo liên kết"
                          : "Tạo lại liên kết"}
                      </button>
                      <button
                        className="eg-danger-btn"
                        disabled={busy}
                        onClick={() => startAct("batches", batch, "cancel")}
                      >
                        Hủy lô
                      </button>
                    </div>
                  )}
                </div>
                {batch.status === "dispatched" && handoverLink?.batchId === batch.id && (
                  <div className="eg-link-field">
                    <span>Liên kết để đơn vị tái chế xác nhận</span>
                    <div className="eg-link-row">
                      <input
                        ref={linkRef}
                        aria-label="Liên kết xác nhận bàn giao"
                        readOnly
                        value={handoverLink.url}
                        onFocus={(event) => event.target.select()}
                      />
                      <button
                        type="button"
                        className="eg-primary-btn"
                        onClick={copyHandoverLink}
                      >
                        Sao chép
                      </button>
                    </div>
                    <p className="eg-link-note">
                      Có hiệu lực bảy ngày và chỉ hiện một lần. Nếu làm mất, hãy
                      tạo lại; liên kết cũ sẽ ngừng hoạt động.
                    </p>
                  </div>
                )}
                <DataTable
                  rows={batch.items}
                  emptyText="Lô chưa có vật liệu."
                  columns={[
                    {
                      key: "material",
                      label: "Vật liệu / Trạm",
                      render: (row) => (
                        <>
                          <span className="eg-cell-main">
                            {row.wasteTypeName}
                          </span>
                          <span className="eg-cell-sub">{row.binName}</span>
                        </>
                      ),
                    },
                    {
                      key: "sent",
                      label: "Giao",
                      render: (row) => (
                        <>
                          <span className="eg-cell-main">
                            {showNumber(row.sentQuantity)} {row.unit}
                          </span>
                          <span className="eg-cell-sub">
                            {showNumber(row.sentWeightKg)} kg
                          </span>
                        </>
                      ),
                      className: "is-right",
                    },
                    {
                      key: "received",
                      label: "Thực nhận",
                      render: (row) =>
                        row.receivedQuantity == null ? (
                          <span className="eg-cell-none">Chưa nhận</span>
                        ) : (
                          <>
                            <span className="eg-cell-main">
                              {showNumber(row.receivedQuantity)} {row.unit}
                            </span>
                            <span className="eg-cell-sub">
                              {showNumber(row.receivedWeightKg)} kg
                            </span>
                          </>
                        ),
                      className: "is-right",
                    },
                  ]}
                />
                {batch.receivedAt && (
                  <p
                    className="eg-muted-block"
                    style={{ marginTop: 14 }}
                  >
                    {batch.receivedBy} xác nhận lúc {showTime(batch.receivedAt)}.{" "}
                    {batch.receiptNote}
                  </p>
                )}
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
