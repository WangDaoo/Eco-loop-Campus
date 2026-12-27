import { useEffect, useState } from "react";
import DataTable from "../components/DataTable";
import { listBins, listUsers } from "../services/supabaseStore";
import {
  loadOperations,
  saveOperation,
  transitionOperation,
} from "../services/operationsStore";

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
const showTime = (value) =>
  value ? new Date(value).toLocaleString("vi-VN") : "—";
function localTime(offsetHours = 0) {
  const date = new Date(Date.now() + offsetHours * 3600000);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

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
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [shift, setShift] = useState({
    volunteerId: "",
    binId: "",
    startsAt: localTime(),
    endsAt: localTime(2),
    note: "",
  });
  const [task, setTask] = useState({
    assignedTo: "",
    binId: "",
    taskType: "collection",
    dueAt: localTime(2),
    note: "",
  });
  const [partner, setPartner] = useState({
    name: "",
    contactName: "",
    email: "",
    phone: "",
    status: "active",
  });
  const [partnerId, setPartnerId] = useState("");
  const [weights, setWeights] = useState({});
  const [batchNote, setBatchNote] = useState("");
  const [handoverLink, setHandoverLink] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([loadOperations(), listUsers(), listBins()])
      .then(([operations, people, stations]) => {
        if (!active) return;
        setData(operations.data);
        setUsers(people.data);
        setBins(stations.data);
        if (people.error || stations.error)
          setMessage("Không tải được người phụ trách hoặc trạm.");
      })
      .catch((error) => {
        if (active) setMessage(error.message);
      });
    const timer = setInterval(() => {
      loadOperations()
        .then((result) => {
          if (active) setData(result.data);
        })
        .catch((error) => {
          if (active) setMessage(error.message);
        });
    }, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
      setData((await loadOperations()).data);
      setMessage("Đã cập nhật vận hành.");
    } catch (error) {
      setMessage(error.message);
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
  const act = (resource, row, action) => {
    const note = ["complete", "cancel"].includes(action)
      ? window.prompt(action === "complete" ? "Kết quả xử lý" : "Lý do hủy", "")
      : "";
    if (["complete", "cancel"].includes(action) && !note?.trim()) return;
    void run(() => transitionOperation(resource, row.id, action, note));
  };
  const dispatch = (batch) =>
    void run(async () => {
      const result = await transitionOperation("batches", batch.id, "dispatch");
      setHandoverLink(
        `${window.location.origin}${window.location.pathname}#/handover/${result.partnerToken}`,
      );
    });

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <h1>Vận hành tại trường</h1>
      </div>
      {message && (
        <p role="status" className="eg-alert">
          {message}
        </p>
      )}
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

      {tab === "shifts" && (
        <section className="eg-card">
          <h2>Phân công ca trực</h2>
          <form
            className="eg-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() =>
                saveOperation("shifts", {
                  ...shift,
                  startsAt: new Date(shift.startsAt).toISOString(),
                  endsAt: new Date(shift.endsAt).toISOString(),
                }),
              );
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
            <button className="eg-primary-btn" disabled={busy} type="submit">
              Phân công
            </button>
          </form>
          <DataTable
            rows={data.dutyShifts}
            emptyText="Chưa có ca trực."
            columns={[
              { key: "volunteerName", label: "Người trực" },
              { key: "binName", label: "Trạm" },
              {
                key: "startsAt",
                label: "Bắt đầu",
                render: (row) => showTime(row.startsAt),
              },
              {
                key: "endsAt",
                label: "Kết thúc",
                render: (row) => showTime(row.endsAt),
              },
              {
                key: "status",
                label: "Trạng thái",
                render: (row) => statusLabels[row.status],
              },
              { key: "note", label: "Ghi chú" },
              {
                key: "actions",
                label: "Thao tác",
                render: (row) =>
                  ["scheduled", "checked_in"].includes(row.status) && (
                    <button
                      type="button"
                      className="eg-small-btn"
                      disabled={busy}
                      onClick={() => act("shifts", row, "cancel")}
                    >
                      Hủy ca
                    </button>
                  ),
              },
            ]}
          />
        </section>
      )}

      {tab === "tasks" && (
        <section className="eg-card">
          <h2>Phiếu công việc</h2>
          <form
            className="eg-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(() =>
                saveOperation("tasks", {
                  ...task,
                  dueAt: new Date(task.dueAt).toISOString(),
                }),
              );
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
            <button className="eg-primary-btn" disabled={busy} type="submit">
              Giao công việc
            </button>
          </form>
          <DataTable
            rows={data.collectionTasks}
            emptyText="Chưa có phiếu công việc."
            columns={[
              { key: "binName", label: "Trạm" },
              { key: "assigneeName", label: "Phụ trách" },
              {
                key: "taskType",
                label: "Công việc",
                render: (row) =>
                  row.taskType === "collection" ? "Thu gom" : "Bảo trì",
              },
              {
                key: "dueAt",
                label: "Hạn xử lý",
                render: (row) => showTime(row.dueAt),
              },
              {
                key: "status",
                label: "Trạng thái",
                render: (row) => statusLabels[row.status],
              },
              {
                key: "completionNote",
                label: "Kết quả",
                render: (row) => row.completionNote || row.note,
              },
              {
                key: "actions",
                label: "Thao tác",
                render: (row) => (
                  <div className="eg-table-actions">
                    {row.status === "scheduled" && (
                      <button
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => act("tasks", row, "start")}
                      >
                        Bắt đầu
                      </button>
                    )}
                    {row.status === "in_progress" && (
                      <button
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => act("tasks", row, "complete")}
                      >
                        Hoàn tất
                      </button>
                    )}
                    {["scheduled", "in_progress"].includes(row.status) && (
                      <button
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => act("tasks", row, "cancel")}
                      >
                        Hủy phiếu
                      </button>
                    )}
                  </div>
                ),
              },
            ]}
          />
        </section>
      )}

      {tab === "partners" && (
        <section className="eg-card">
          <h2>Đơn vị tiếp nhận</h2>
          <form
            className="eg-form"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                await saveOperation("partners", partner);
                setPartner({
                  name: "",
                  contactName: "",
                  email: "",
                  phone: "",
                  status: "active",
                });
              });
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
                value={partner.contactName}
                onChange={(event) =>
                  update(setPartner, "contactName", event.target.value)
                }
              />
            </label>
            <label>
              Email đối tác
              <input
                type="email"
                value={partner.email}
                onChange={(event) =>
                  update(setPartner, "email", event.target.value)
                }
              />
            </label>
            <label>
              Điện thoại đối tác
              <input
                value={partner.phone}
                onChange={(event) =>
                  update(setPartner, "phone", event.target.value)
                }
              />
            </label>
            <label>
              Trạng thái đơn vị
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
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Lưu đơn vị
            </button>
          </form>
          <DataTable
            rows={data.partners}
            emptyText="Chưa có đơn vị tái chế."
            columns={[
              { key: "name", label: "Đơn vị" },
              { key: "contactName", label: "Đầu mối" },
              { key: "email", label: "Email" },
              { key: "phone", label: "Điện thoại" },
              {
                key: "status",
                label: "Trạng thái",
                render: (row) =>
                  row.status === "active" ? "Hoạt động" : "Tạm ngừng",
              },
              {
                key: "edit",
                label: "Thao tác",
                render: (row) => (
                  <button
                    type="button"
                    className="eg-small-btn"
                    onClick={() => setPartner(row)}
                  >
                    Sửa đơn vị
                  </button>
                ),
              },
            ]}
          />
        </section>
      )}

      {tab === "batches" && (
        <>
          <section className="eg-card">
            <h2>Tạo lô bàn giao</h2>
            <form
              className="eg-form"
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
                });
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
                            if (event.target.checked) next[row.id] = "";
                            else delete next[row.id];
                            return next;
                          })
                        }
                      />
                    ),
                  },
                  { key: "binName", label: "Trạm" },
                  { key: "wasteTypeName", label: "Vật liệu" },
                  {
                    key: "quantity",
                    label: "Số lượng",
                    render: (row) => `${row.quantity} ${row.unit}`,
                  },
                  {
                    key: "collectedAt",
                    label: "Thu gom",
                    render: (row) => showTime(row.collectedAt),
                  },
                  {
                    key: "weight",
                    label: "Khối lượng cân (kg)",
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
              <button
                type="submit"
                className="eg-primary-btn"
                disabled={busy || Object.keys(weights).length === 0}
              >
                Tạo lô
              </button>
              {Object.keys(weights).length > 0 && (
                <button
                  type="button"
                  className="eg-secondary-btn"
                  disabled={busy}
                  onClick={() => setWeights({})}
                >
                  Xóa lựa chọn vật liệu
                </button>
              )}
            </form>
          </section>
          {handoverLink && (
            <section className="eg-card">
              <label>
                Liên kết để đơn vị tái chế xác nhận
                <input
                  aria-label="Liên kết xác nhận bàn giao"
                  readOnly
                  value={handoverLink}
                  onFocus={(event) => event.target.select()}
                  style={{ width: "100%" }}
                />
              </label>
              <p>
                Liên kết có hiệu lực bảy ngày. Tạo lại liên kết sẽ thay thế liên
                kết trước.
              </p>
            </section>
          )}
          {data.batches.map((batch) => (
            <section key={batch.id} className="eg-card">
              <h2>
                {batch.partnerName} — {statusLabels[batch.status]}
              </h2>
              <p>
                {batch.id} · Tạo {showTime(batch.createdAt)} · Giao{" "}
                {showTime(batch.dispatchedAt)}
              </p>
              {batch.note && <p>{batch.note}</p>}
              <DataTable
                rows={batch.items}
                emptyText="Lô chưa có vật liệu."
                columns={[
                  { key: "binName", label: "Trạm" },
                  { key: "wasteTypeName", label: "Vật liệu" },
                  {
                    key: "sentQuantity",
                    label: "Số lượng giao",
                    render: (row) => `${row.sentQuantity} ${row.unit}`,
                  },
                  { key: "sentWeightKg", label: "Cân giao (kg)" },
                  {
                    key: "receivedQuantity",
                    label: "Thực nhận",
                    render: (row) =>
                      row.receivedQuantity == null
                        ? "—"
                        : `${row.receivedQuantity} ${row.unit}`,
                  },
                  {
                    key: "receivedWeightKg",
                    label: "Cân nhận (kg)",
                    render: (row) => row.receivedWeightKg ?? "—",
                  },
                ]}
              />
              {batch.receivedAt && (
                <p>
                  {batch.receivedBy} xác nhận lúc {showTime(batch.receivedAt)}.{" "}
                  {batch.receiptNote}
                </p>
              )}
              {["draft", "dispatched"].includes(batch.status) && (
                <div className="eg-table-actions">
                  <button
                    className="eg-primary-btn"
                    disabled={busy}
                    onClick={() => dispatch(batch)}
                  >
                    {batch.status === "draft"
                      ? "Ghi nhận giao và tạo liên kết"
                      : "Tạo lại liên kết xác nhận"}
                  </button>
                  <button
                    className="eg-secondary-btn"
                    disabled={busy}
                    onClick={() => act("batches", batch, "cancel")}
                  >
                    Hủy lô
                  </button>
                </div>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
