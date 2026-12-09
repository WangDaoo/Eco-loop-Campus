import { useEffect, useState } from "react";
import { requestBackend } from "../services/supabaseStore";
import { dailyRequest } from "../services/dailyStore";

const labels = {
  open: "Chờ xử lý",
  accepted: "Chấp nhận",
  rejected: "Từ chối",
  unread: "Chưa xử lý",
  in_progress: "Đang xử lý",
  resolved: "Đã giải quyết",
  opening: "Tồn đầu",
  receipt: "Nhập",
  issue: "Xuất",
  catalog: "Sửa danh mục",
  redemption: "Đổi quà",
  refund: "Hoàn kho",
};
const time = (value) => new Date(value).toLocaleString("vi-VN");

function AppealForm({ appeal, busy, run }) {
  const [response, setResponse] = useState("");
  const [delta, setDelta] = useState(0);
  const [status, setStatus] = useState("accepted");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          dailyRequest(`/appeals/${appeal.id}/resolve`, {
            response,
            status,
            pointAdjustment: status === "accepted" ? delta : 0,
          }),
        );
      }}
    >
      <fieldset disabled={busy} style={{ display: "grid", gap: 10, border: 0 }}>
        <legend>Xử lý khiếu nại {appeal.id}</legend>
        <label>
          Kết quả{" "}
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="accepted">Chấp nhận</option>
            <option value="rejected">Từ chối</option>
          </select>
        </label>
        <label>
          Điểm điều chỉnh{" "}
          <input
            disabled={status === "rejected"}
            type="number"
            min="-1000000"
            max="1000000"
            step="1"
            value={status === "accepted" ? delta : 0}
            onChange={(e) => setDelta(Number(e.target.value))}
          />
        </label>
        <label>
          Phúc đáp{" "}
          <textarea
            required
            maxLength={2000}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
          />
        </label>
        <button type="submit">Lưu kết quả khiếu nại</button>
      </fieldset>
    </form>
  );
}

function FeedbackThread({ feedback, messages, busy, run }) {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("in_progress");
  return (
    <article className="eg-card">
      <h3>
        {feedback.userName} · {labels[feedback.status]}
      </h3>
      <p>{feedback.message}</p>
      <ol>
        {messages.map((m) => (
          <li key={m.id}>
            <strong>
              {m.authorRole === "admin" ? "Quản trị viên" : "Người gửi"}
            </strong>{" "}
            · {time(m.createdAt)}
            <p>{m.message}</p>
          </li>
        ))}
      </ol>
      {feedback.adminNote && !messages.length && (
        <p>Phúc đáp trước đây · {feedback.adminNote}</p>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await dailyRequest(`/feedback/${feedback.id}/messages`, {
              message,
              status,
            });
            setMessage("");
          });
        }}
      >
        <fieldset
          disabled={busy}
          style={{ display: "grid", gap: 10, border: 0 }}
        >
          <legend>Trả lời {feedback.userName}</legend>
          <label>
            Nội dung trả lời{" "}
            <textarea
              required
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <label>
            Trạng thái sau trả lời{" "}
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="in_progress">Đang xử lý</option>
              <option value="resolved">Đã giải quyết</option>
              <option value="rejected">Từ chối</option>
            </select>
          </label>
          <button type="submit">Gửi trả lời</button>
        </fieldset>
      </form>
    </article>
  );
}

export default function DailyToolsPage() {
  const [focus] = useState(() =>
    new URLSearchParams(window.location.hash.split("?")[1] || "").get("focus"),
  );
  const [tab, setTab] = useState(focus ? "appeals" : "notifications");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [stock, setStock] = useState({
    rewardId: "",
    delta: 1,
    openingStock: 0,
    minimumStock: 0,
    reason: "",
  });
  useEffect(() => {
    if (focus && data && tab === "appeals") {
      const selected = document.getElementById("appeal-" + focus);
      selected?.scrollIntoView?.({ block: "center" });
      selected?.focus();
    }
  }, [focus, data, tab]);
  useEffect(() => {
    let active = true;
    dailyRequest()
      .then((r) => {
        if (active) setData(r.data);
      })
      .catch((e) => {
        if (active) setMessage(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  const run = async (action) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      setData((await dailyRequest()).data);
      setMessage("Đã lưu.");
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };
  const reward = data?.rewards.find((r) => r.id === stock.rewardId);
  return (
    <div className="eg-page eg-daily-tools">
      <h1>Công cụ hằng ngày</h1>
      <p>Hộp thư, xử lý khiếu nại, trao đổi phản hồi và đối soát kho quà.</p>
      <div role="group" aria-label="Chọn công cụ">
        {[
          ["notifications", "Thông báo"],
          ["appeals", "Khiếu nại"],
          ["feedback", "Trao đổi phản hồi"],
          ["stock", "Kho quà"],
        ].map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {message && <p role="status">{message}</p>}
      <button disabled={busy} type="button" onClick={() => run(async () => {})}>
        Tải lại
      </button>
      {!data ? (
        <p>Đang tải dữ liệu…</p>
      ) : (
        <>
          {tab === "notifications" && (
            <section>
              <h2>Thông báo · {data.unreadCount} chưa đọc</h2>
              {data.notifications.length === 0 && <p>Chưa có thông báo.</p>}
              <ul>
                {data.notifications.map((n) => (
                  <li key={n.id}>
                    <strong>{n.title}</strong> · {time(n.createdAt)}
                    <p>{n.body}</p>
                    {!n.readAt && (
                      <button
                        disabled={busy}
                        type="button"
                        onClick={() =>
                          run(() =>
                            requestBackend(
                              `/api/mobile/daily/notifications/${n.id}/read`,
                              { method: "POST" },
                            ),
                          )
                        }
                      >
                        Đánh dấu đã đọc
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tab === "appeals" && (
            <section>
              <h2>Khiếu nại</h2>
              <p>
                Điều chỉnh điểm được ghi riêng trong lịch sử. Số liệu vật liệu
                đã xác minh và bàn giao được giữ nguyên.
              </p>
              {data.appeals.length === 0 && <p>Chưa có khiếu nại.</p>}
              {data.appeals.map((a) => (
                <article
                  key={a.id}
                  id={"appeal-" + a.id}
                  tabIndex={-1}
                  className="eg-card"
                >
                  <h3>
                    {a.userName} · {labels[a.status]}
                  </h3>
                  <p>
                    Lượt gửi {a.submissionId} · {time(a.createdAt)}
                  </p>
                  <p>{a.message}</p>
                  {a.status === "open" ? (
                    <AppealForm appeal={a} busy={busy} run={run} />
                  ) : (
                    <p>
                      {a.adminResponse} · Điều chỉnh {a.pointAdjustment} điểm
                    </p>
                  )}
                </article>
              ))}
            </section>
          )}
          {tab === "feedback" && (
            <section>
              <h2>Trao đổi phản hồi</h2>
              {data.feedbacks.length === 0 && <p>Chưa có phản hồi.</p>}
              {data.feedbacks.map((f) => (
                <FeedbackThread
                  key={f.id}
                  feedback={f}
                  messages={data.feedbackMessages.filter(
                    (m) => m.feedbackId === f.id,
                  )}
                  busy={busy}
                  run={run}
                />
              ))}
            </section>
          )}
          {tab === "stock" && (
            <section>
              <h2>Kho quà</h2>
              <ul>
                {data.rewards.map((r) => (
                  <li key={r.id}>
                    {r.title} · Tồn {r.stock ?? "Không giới hạn"} · Ngưỡng báo{" "}
                    {r.minimumStock}
                    {r.stock !== null && r.stock <= r.minimumStock
                      ? " · Cần nhập thêm"
                      : ""}
                  </li>
                ))}
              </ul>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() =>
                    dailyRequest(`/stock/${stock.rewardId}`, {
                      reason: stock.reason,
                      minimumStock: stock.minimumStock,
                      ...(reward?.stock === null
                        ? { openingStock: stock.openingStock }
                        : { delta: stock.delta }),
                    }),
                  );
                }}
              >
                <fieldset
                  disabled={busy}
                  style={{ display: "grid", gap: 10, border: 0 }}
                >
                  <legend>Nhập, xuất và điều chỉnh tồn</legend>
                  <label>
                    Quà{" "}
                    <select
                      required
                      value={stock.rewardId}
                      onChange={(e) => {
                        const r = data.rewards.find(
                          (r) => r.id === e.target.value,
                        );
                        setStock({
                          ...stock,
                          rewardId: e.target.value,
                          minimumStock: r?.minimumStock || 0,
                        });
                      }}
                    >
                      <option value="">Chọn quà</option>
                      {data.rewards.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  {reward?.stock === null ? (
                    <label>
                      Tồn đầu{" "}
                      <input
                        required
                        type="number"
                        min="0"
                        max="1000000"
                        step="1"
                        value={stock.openingStock}
                        onChange={(e) =>
                          setStock({
                            ...stock,
                            openingStock: Number(e.target.value),
                          })
                        }
                      />
                    </label>
                  ) : (
                    <label>
                      Số lượng nhập (+) hoặc xuất (−){" "}
                      <input
                        required
                        type="number"
                        min="-1000000"
                        max="1000000"
                        step="1"
                        value={stock.delta}
                        onChange={(e) =>
                          setStock({ ...stock, delta: Number(e.target.value) })
                        }
                      />
                    </label>
                  )}
                  <label>
                    Ngưỡng báo sắp hết{" "}
                    <input
                      required
                      type="number"
                      min="0"
                      max="1000000"
                      step="1"
                      value={stock.minimumStock}
                      onChange={(e) =>
                        setStock({
                          ...stock,
                          minimumStock: Number(e.target.value),
                        })
                      }
                    />
                  </label>
                  <label>
                    Lý do{" "}
                    <textarea
                      required
                      maxLength={2000}
                      value={stock.reason}
                      onChange={(e) =>
                        setStock({ ...stock, reason: e.target.value })
                      }
                    />
                  </label>
                  <button type="submit">Ghi sổ kho</button>
                </fieldset>
              </form>
              <h3>Biến động gần nhất</h3>
              <div style={{ overflowX: "auto" }}>
                <table>
                  <thead>
                    <tr>
                      {[
                        "Thời gian",
                        "Quà",
                        "Nghiệp vụ",
                        "Trước",
                        "Thay đổi",
                        "Sau",
                        "Lý do / tham chiếu",
                      ].map((h) => (
                        <th key={h} scope="col">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.stockMovements.map((m) => (
                      <tr key={m.id}>
                        <td>{time(m.createdAt)}</td>
                        <td>{m.rewardTitle}</td>
                        <td>{labels[m.kind] || m.kind}</td>
                        <td>{m.stockBefore ?? "—"}</td>
                        <td>{m.delta ?? "—"}</td>
                        <td>{m.stockAfter ?? "Không giới hạn"}</td>
                        <td>{m.reason || m.referenceId || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
