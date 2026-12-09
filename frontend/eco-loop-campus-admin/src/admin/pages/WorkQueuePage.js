import { useCallback, useEffect, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { requestBackend } from "../services/supabaseStore";
import "./LifecyclePage.css";

const states = {
  open: "Chưa xử lý",
  in_progress: "Đang xử lý",
  waiting: "Đang chờ",
  blocked: "Vướng điều kiện",
  resolved: "Đã xử lý",
  cancelled: "Đã hủy",
};
export function WorkSummary() {
  const [stats, setStats] = useState(null);
  useEffect(() => {
    requestBackend("/api/admin/work?limit=1")
      .then((r) => setStats(r.stats))
      .catch(() => undefined);
  }, []);
  return (
    <section className="eg-card">
      <div className="eg-card-head">
        <h2>Việc cần xử lý</h2>
        <Link to="/work">Mở bảng công việc</Link>
      </div>
      {stats && (
        <p>
          {stats.total} việc mở · {stats.mine} việc của tôi · {stats.unassigned}{" "}
          chưa phân công · {stats.overdue} quá hạn
        </p>
      )}
    </section>
  );
}

export default function WorkQueuePage() {
  const generation = useRef(0);
  const [rows, setRows] = useState([]);
  const [users, setUsers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [stats, setStats] = useState({});
  const [filters, setFilters] = useState({});
  const [cursor, setCursor] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reason, setReason] = useState("");
  const [assignees, setAssignees] = useState({});
  const [dates, setDates] = useState({});
  const [history, setHistory] = useState({});
  const [health, setHealth] = useState(null);
  const load = useCallback(
    async (append = false, pageCursor = null) => {
      const ticket = ++generation.current;
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.set(key, value);
      });
      if (append && pageCursor) params.set("cursor", pageCursor);
      const r = await requestBackend("/api/admin/work?" + params);
      if (ticket !== generation.current) return;
      setRows((old) => (append ? [...old, ...r.data] : r.data));
      setStats(r.stats);
      setCursor(r.nextCursor);
    },
    [filters],
  );
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  useEffect(() => {
    requestBackend("/api/admin/work-health")
      .then((r) => setHealth(r.data))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    requestBackend("/api/admin/inventory/locations")
      .then((r) => setLocations(r.data))
      .catch((e) => setError(e.message));
    requestBackend("/api/admin/users")
      .then((r) => setUsers(r.data))
      .catch((e) => setError(e.message));
  }, []);
  async function run(row, action, extra = {}) {
    if (busy) return;
    if (!reason.trim()) {
      setError("Nhập lý do trước khi thay đổi công việc.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await requestBackend(`/api/admin/work/${row.id}/${action}`, {
        method: "POST",
        body: { version: row.version, reason, ...extra },
      });
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="eg-page eg-lifecycle">
      <h1>Công việc cần xử lý</h1>
      <p>
        Việc được tạo từ hồ sơ nghiệp vụ. Duyệt thưởng, hoàn điểm và kiểm nhận
        hàng được thực hiện tại hồ sơ nguồn.
      </p>
      {error && (
        <p role="alert" className="eg-lifecycle-error">
          {error}
        </p>
      )}
      {health && (
        <p>
          Nhắc nền:{" "}
          {health.mode === "background"
            ? "Đang chạy"
            : "Chưa bật; danh sách cập nhật khi mở bảng"}
          {health.lastError ? " · Cần kiểm tra worker" : ""}
        </p>
      )}
      <p role="status">
        {stats.total ?? 0} việc · {stats.mine ?? 0} của tôi ·{" "}
        {stats.unassigned ?? 0} chưa phân công · {stats.overdue ?? 0} quá hạn
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
        {[
          ["mine", "Việc của tôi"],
          ["unassigned", "Chưa phân công"],
          ["overdue", "Quá hạn"],
        ].map(([key, label]) => (
          <label key={key}>
            <input
              type="checkbox"
              checked={!!filters[key]}
              onChange={(e) =>
                setFilters((v) => ({
                  ...v,
                  [key]: e.target.checked ? "true" : "",
                }))
              }
            />
            {label}
          </label>
        ))}
        <label>
          Trạng thái
          <select
            value={filters.status || ""}
            onChange={(e) =>
              setFilters((v) => ({ ...v, status: e.target.value }))
            }
          >
            <option value="">Các việc đang mở</option>
            {Object.entries(states).map(([key, value]) => (
              <option key={key} value={key}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Tìm mã hoặc nội dung
          <input
            value={filters.search || ""}
            onChange={(e) =>
              setFilters((v) => ({ ...v, search: e.target.value }))
            }
          />
        </label>
        {[
          ["locationId", "Địa điểm", locations.map((l) => [l.id, l.name])],
          ["assigneeId", "Người phụ trách", users.map((u) => [u.id, u.name])],
          [
            "priority",
            "Mức ưu tiên",
            [
              ["1", "Cao"],
              ["2", "Thường"],
              ["3", "Thấp"],
            ],
          ],
          [
            "sourceType",
            "Loại hồ sơ",
            [
              ["award", "Đề nghị thưởng"],
              ["return", "Hàng trả"],
              ["return_line", "Nhập lại hàng trả"],
              ["appeal", "Khiếu nại"],
              ["risk", "Giao dịch bất thường"],
              ["permission", "Quyền nghiệp vụ"],
              ["benefit", "Đối soát quyền lợi"],
              ["transfer", "Điều chuyển"],
              ["count", "Kiểm kê"],
            ],
          ],
        ].map(([key, label, options]) => (
          <label key={key}>
            {label}
            <select
              value={filters[key] || ""}
              onChange={(e) =>
                setFilters((v) => ({ ...v, [key]: e.target.value }))
              }
            >
              <option value="">Tất cả</option>
              {options.map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <label>
        Lý do thay đổi công việc
        <textarea
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
      </label>
      <button
        disabled={busy}
        onClick={() => load().catch((e) => setError(e.message))}
      >
        Tải lại công việc
      </button>
      {rows.map((w) => (
        <article key={w.id}>
          <h2 style={{ fontSize: 18 }}>
            {w.title} · {states[w.status]}
          </h2>
          <p>
            Mã hồ sơ: {w.sourceId} · ưu tiên {w.priority} · hạn{" "}
            {new Date(w.dueAt).toLocaleString("vi-VN")}
            {new Date(w.dueAt) < new Date() ? " · QUÁ HẠN" : ""}
          </p>
          <p>
            Phụ trách:{" "}
            {users.find((u) => u.id === w.assigneeId)?.name || "Chưa phân công"}
          </p>
          <Link to={w.href}>Mở hồ sơ để xử lý</Link>
          {!["resolved", "cancelled"].includes(w.status) && (
            <>
              <button disabled={busy} onClick={() => run(w, "claim")}>
                Nhận việc
              </button>
              <label>
                Giao cho
                <select
                  value={assignees[w.id] || ""}
                  onChange={(e) =>
                    setAssignees((v) => ({ ...v, [w.id]: e.target.value }))
                  }
                >
                  <option value="">Chọn người đủ quyền</option>
                  {users
                    .filter(
                      (u) =>
                        u.status === "active" &&
                        !w.excludedUsers.includes(u.id),
                    )
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                </select>
              </label>
              <button
                disabled={busy || !assignees[w.id]}
                onClick={() =>
                  run(w, "assign", { assigneeId: assignees[w.id] })
                }
              >
                Lưu phân công
              </button>
              <label>
                Đổi hạn có lý do
                <input
                  type="datetime-local"
                  value={dates[w.id] || ""}
                  onChange={(e) =>
                    setDates((v) => ({ ...v, [w.id]: e.target.value }))
                  }
                />
              </label>
              <button
                disabled={busy || !dates[w.id]}
                onClick={() =>
                  run(w, "schedule", {
                    dueAt: new Date(dates[w.id]).toISOString(),
                    priority: w.priority,
                  })
                }
              >
                Lưu hạn mới
              </button>
              {["in_progress", "waiting", "blocked"].map((status) => (
                <button
                  disabled={busy}
                  key={status}
                  onClick={() => run(w, "state", { status })}
                >
                  {states[status]}
                </button>
              ))}
              {w.sourceType === "permission" && w.step !== "review_legacy" && (
                <button disabled={busy} onClick={() => run(w, "acknowledge")}>
                  Đã rà soát, không tự gia hạn
                </button>
              )}
            </>
          )}
          <button
            onClick={async () => {
              try {
                const r = await requestBackend("/api/admin/work/" + w.id);
                setHistory((v) => ({ ...v, [w.id]: r.data.events }));
              } catch (e) {
                setError(e.message);
              }
            }}
          >
            Xem lịch sử quyết định
          </button>
          {(history[w.id] || []).map((e) => (
            <p key={e.id}>
              {new Date(e.createdAt).toLocaleString("vi-VN")} · {e.action} ·{" "}
              {users.find((u) => u.id === e.actorId)?.name ||
                e.actorId ||
                "Hệ thống"}{" "}
              · {e.reason}
            </p>
          ))}
        </article>
      ))}
      {!rows.length && <p>Không có công việc khớp bộ lọc.</p>}
      {cursor && (
        <button
          disabled={busy}
          onClick={() => load(true, cursor).catch((e) => setError(e.message))}
        >
          Xem công việc tiếp
        </button>
      )}
    </div>
  );
}
