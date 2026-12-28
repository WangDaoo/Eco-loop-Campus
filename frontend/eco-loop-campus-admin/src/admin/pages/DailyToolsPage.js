import { ArrowClockwise, BellSimple, ChatCircle, Gift, MegaphoneSimple, Warning } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import DataTable from "../components/DataTable";
import StatusBadge from "../components/StatusBadge";
import { requestBackend } from "../services/supabaseStore";
import { dailyRequest } from "../services/dailyStore";
import "../styles/daily-tools.css";

const SAVED = "Đã lưu.";
const RELOADED = "Đã tải lại dữ liệu.";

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
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const time = (value) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Không rõ" : dateTime.format(date);
};
const isOpenThread = (feedback) => feedback.status === "unread" || feedback.status === "in_progress";
const signed = (value) => (value > 0 ? `+${value}` : String(value).replace("-", "−"));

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
      <fieldset disabled={busy} className="eg-form eg-daily-fieldset">
        <legend className="eg-visually-hidden">Xử lý khiếu nại {appeal.id}</legend>
        <label>
          Kết quả
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="accepted">Chấp nhận</option>
            <option value="rejected">Từ chối</option>
          </select>
        </label>
        <label>
          Điểm điều chỉnh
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
        <label className="eg-wide-field">
          Phúc đáp
          <textarea
            required
            rows={3}
            maxLength={2000}
            value={response}
            onChange={(e) => setResponse(e.target.value)}
          />
        </label>
        <div className="eg-form-actions">
          <button type="submit" className="eg-primary-btn">
            Lưu kết quả khiếu nại
          </button>
        </div>
      </fieldset>
    </form>
  );
}

function FeedbackThread({ feedback, messages, busy, run }) {
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState("in_progress");
  const [replying, setReplying] = useState(false);
  return (
    <article className="eg-card eg-thread">
      <div className="eg-card-head">
        <h3>{feedback.userName}</h3>
        <StatusBadge status={feedback.status}>{labels[feedback.status]}</StatusBadge>
      </div>
      <p className="eg-thread-origin">{feedback.message}</p>
      {messages.length > 0 && (
        <div className="eg-thread-messages">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`eg-thread-msg${m.authorRole === "admin" ? " is-admin" : ""}`}
            >
              <div className="eg-thread-msg-meta">
                <strong>
                  {m.authorRole === "admin" ? "Quản trị viên" : "Người gửi"}
                </strong>
                <span>·</span>
                <span>{time(m.createdAt)}</span>
              </div>
              <p className="eg-thread-msg-body">{m.message}</p>
            </div>
          ))}
        </div>
      )}
      {feedback.adminNote && !messages.length && (
        <p className="eg-thread-note">Ghi chú trước đây: {feedback.adminNote}</p>
      )}
      {!replying && (
        <div className="eg-button-row">
          <button type="button" className="eg-secondary-btn" onClick={() => setReplying(true)}>
            <ChatCircle size={16} aria-hidden="true" />
            {isOpenThread(feedback) ? "Trả lời" : "Trả lời thêm"}
          </button>
        </div>
      )}
      {replying && <form
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await dailyRequest(`/feedback/${feedback.id}/messages`, {
              message,
              status,
            });
            setMessage("");
            setReplying(false);
          });
        }}
      >
        <fieldset disabled={busy} className="eg-form eg-daily-fieldset">
          <legend className="eg-visually-hidden">Trả lời {feedback.userName}</legend>
          <label className="eg-wide-field">
            Nội dung trả lời
            <textarea
              autoFocus
              required
              rows={3}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </label>
          <label>
            Trạng thái sau trả lời
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="in_progress">Đang xử lý</option>
              <option value="resolved">Đã giải quyết</option>
              <option value="rejected">Từ chối</option>
            </select>
          </label>
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={() => setReplying(false)}>
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn">
              Gửi trả lời
            </button>
          </div>
        </fieldset>
      </form>}
    </article>
  );
}

const TABS = [
  { key: "notifications", label: "Thông báo", icon: BellSimple },
  { key: "appeals", label: "Khiếu nại", icon: MegaphoneSimple },
  { key: "feedback", label: "Trao đổi phản hồi", icon: ChatCircle },
  { key: "stock", label: "Kho quà", icon: Gift },
];

export default function DailyToolsPage() {
  const [tab, setTab] = useState("notifications");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [stock, setStock] = useState({
    rewardId: "",
    delta: 1,
    openingStock: 0,
    minimumStock: 0,
    reason: "",
  });

  const stockFormRef = useRef(null);

  const loadData = async (setLoad = false) => {
    if (setLoad) setLoading(true);
    setError("");
    try {
      const r = await dailyRequest();
      setData(r.data);
    } catch (e) {
      setError(e.message);
    } finally {
      if (setLoad) setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    dailyRequest()
      .then((r) => {
        if (active) { setData(r.data); setLoading(false); }
      })
      .catch((e) => {
        if (active) { setError(e.message); setLoading(false); }
      });
    return () => { active = false; };
  }, []);

  const run = async (action, done = SAVED) => {
    setBusy(true);
    setMessage("");
    try {
      await action();
      const r = await dailyRequest();
      setData(r.data);
      setMessage(done);
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  };

  const reward = data?.rewards.find((r) => r.id === stock.rewardId);

  const selectReward = (rewardId) => {
    const next = data.rewards.find((r) => r.id === rewardId);
    setStock((current) => ({ ...current, rewardId, minimumStock: next?.minimumStock || 0 }));
  };

  const rewardColumns = [
    { key: "title", label: "Quà", render: (r) => <span className="eg-cell-main">{r.title}</span> },
    {
      key: "stock",
      label: "Tồn kho",
      className: "is-right",
      render: (r) => (r.stock === null ? <span className="eg-cell-muted">Không giới hạn</span> : <strong>{r.stock}</strong>),
    },
    {
      key: "minimumStock",
      label: "Báo khi còn",
      className: "is-right",
      render: (r) => (r.minimumStock > 0 ? r.minimumStock : <span className="eg-cell-muted">Chưa đặt</span>),
    },
    {
      key: "state",
      label: "Tình trạng",
      render: (r) =>
        r.stock !== null && r.stock <= r.minimumStock ? (
          <span className="eg-reward-low-badge"><Warning size={13} weight="bold" aria-hidden="true" />Cần nhập</span>
        ) : (
          <span className="eg-cell-muted">Đủ hàng</span>
        ),
    },
    {
      key: "action",
      label: "",
      render: (r) => (
        <div className="eg-table-actions">
          <button
            type="button"
            className="eg-small-btn"
            aria-label={`Nhập hoặc xuất kho ${r.title}`}
            onClick={() => {
              selectReward(r.id);
              stockFormRef.current?.scrollIntoView?.({ behavior: "smooth", block: "center" });
              stockFormRef.current?.querySelector("input")?.focus({ preventScroll: true });
            }}
          >
            Nhập / xuất
          </button>
        </div>
      ),
    },
  ];

  const movementColumns = [
    { key: "createdAt", label: "Thời gian", className: "is-nowrap", render: (m) => time(m.createdAt) },
    { key: "rewardTitle", label: "Quà", render: (m) => <span className="eg-cell-main">{m.rewardTitle}</span> },
    { key: "kind", label: "Nghiệp vụ", className: "is-nowrap", render: (m) => labels[m.kind] || m.kind },
    { key: "stockBefore", label: "Trước", className: "is-right", render: (m) => m.stockBefore ?? "—" },
    { key: "delta", label: "Thay đổi", className: "is-right", render: (m) => (m.delta === null || m.delta === undefined ? "—" : <strong>{signed(m.delta)}</strong>) },
    { key: "stockAfter", label: "Sau", className: "is-right", render: (m) => m.stockAfter ?? "Không giới hạn" },
    { key: "reason", label: "Lý do hoặc mã liên quan", render: (m) => m.reason || m.referenceId || "—" },
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Công cụ hằng ngày</h1>
          <p>Hộp thư, xử lý khiếu nại, trao đổi phản hồi và đối soát kho quà.</p>
        </div>
        <div className="eg-button-row">
          <button
            type="button"
            className="eg-secondary-btn"
            disabled={busy || loading}
            aria-label="Tải lại dữ liệu"
            onClick={() => run(async () => {}, RELOADED)}
          >
            <ArrowClockwise size={16} weight="bold" aria-hidden="true" />
            Tải lại
          </button>
        </div>
      </div>

      {message && <p role="status" className={`eg-alert${message === SAVED || message === RELOADED ? " is-success" : ""}`}>{message}</p>}
      {error && !loading && (
        <div className="eg-alert has-action">
          <span>{error}</span>
          <button
            type="button"
            className="eg-small-btn"
            onClick={() => loadData(true)}
          >
            Thử lại
          </button>
        </div>
      )}

      <div className="eg-tab-list" role="group" aria-label="Chọn công cụ">
        {TABS.map(({ key, label, icon: Icon }) => {
          const isActive = tab === key;
          const badge =
            key === "notifications" && data
              ? data.unreadCount
              : key === "appeals" && data
              ? data.appeals.filter((a) => a.status === "open").length
              : key === "feedback" && data
              ? data.feedbacks.filter(isOpenThread).length
              : 0;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={isActive}
              className={`eg-tab-button${isActive ? " is-active" : ""}`}
              onClick={() => { setTab(key); setMessage(""); }}
            >
              <Icon size={15} weight="bold" aria-hidden="true" />
              {label}
              {badge > 0 && (
                <span className="eg-tab-badge" aria-hidden="true">
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {loading ? (
        <section className="eg-card">
          <div className="eg-skeleton-list" role="status" aria-label="Đang tải dữ liệu">
            {[0, 1, 2, 3].map((index) => <span key={index} className="eg-skeleton" />)}
          </div>
        </section>
      ) : !data ? null : (
        <div className="eg-tab-panel" role="tabpanel">
          {tab === "notifications" && (
            <section className="eg-card">
              <div className="eg-card-head">
                <h2>Thông báo</h2>
                {data.unreadCount > 0 && <span className="eg-cell-muted">{data.unreadCount} chưa đọc</span>}
              </div>
              {data.notifications.length === 0 ? (
                <div className="eg-empty">
                  <BellSimple size={26} aria-hidden="true" />
                  <strong>Không có thông báo nào</strong>
                  <span>Thông báo từ hệ thống sẽ xuất hiện ở đây.</span>
                </div>
              ) : (
                <ul className="eg-notification-list">
                  {data.notifications.map((n) => (
                    <li key={n.id} className={`eg-notification-item${!n.readAt ? " is-unread" : ""}`}>
                      <div>
                        <strong>{n.title}{!n.readAt && <span className="eg-visually-hidden"> (chưa đọc)</span>}</strong>
                        <p>{n.body}</p>
                      </div>
                      <div className="eg-notification-side">
                        <time dateTime={n.createdAt}>{time(n.createdAt)}</time>
                        {!n.readAt && (
                          <button
                            disabled={busy}
                            type="button"
                            className="eg-small-btn"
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
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {tab === "appeals" && (
            <div className="eg-stack">
              <p className="eg-tab-note">Điểm điều chỉnh được ghi thành một dòng riêng trong lịch sử. Khối lượng đã xác minh và đã bàn giao được giữ nguyên.</p>
              {data.appeals.length === 0 && (
                <div className="eg-card eg-empty">
                  <MegaphoneSimple size={26} aria-hidden="true" />
                  <strong>Chưa có khiếu nại nào</strong>
                  <span>Khi sinh viên khiếu nại một lượt gửi rác, yêu cầu sẽ hiện ở đây.</span>
                </div>
              )}
              {data.appeals.map((a) => (
                <article key={a.id} className="eg-card">
                  <div className="eg-card-head">
                    <div>
                      <h3>{a.userName}</h3>
                      <p>Lượt gửi {a.submissionId} · {time(a.createdAt)}</p>
                    </div>
                    <StatusBadge status={a.status}>{labels[a.status]}</StatusBadge>
                  </div>
                  <blockquote className="eg-quote eg-appeal-message">{a.message}</blockquote>
                  {a.status === "open" ? (
                    <AppealForm appeal={a} busy={busy} run={run} />
                  ) : (
                    <div className="eg-appeal-adj">
                      <span>{a.adminResponse}</span>
                      {a.pointAdjustment !== 0 && (
                        <strong>Điều chỉnh {signed(a.pointAdjustment)} điểm</strong>
                      )}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {tab === "feedback" && (
            <div className="eg-stack">
              {data.feedbacks.length === 0 ? (
                <div className="eg-card eg-empty">
                  <ChatCircle size={26} aria-hidden="true" />
                  <strong>Chưa có trao đổi nào</strong>
                  <span>Các trao đổi từ sinh viên sẽ xuất hiện ở đây.</span>
                </div>
              ) : null}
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
            </div>
          )}

          {tab === "stock" && (
            <div className="eg-stack">
              <section className="eg-card">
                <div className="eg-card-head">
                  <h2>Tình trạng kho</h2>
                </div>
                <DataTable columns={rewardColumns} rows={data.rewards} emptyText="Chưa có quà nào trong danh mục. Thêm quà ở trang Ecopoint, thẻ Sản phẩm." />
              </section>

              <section className="eg-card">
                <div className="eg-card-head">
                  <h2>Nhập, xuất và điều chỉnh tồn</h2>
                </div>
                <form
                  ref={stockFormRef}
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
                    className="eg-form eg-stock-form eg-daily-fieldset"
                  >
                    <legend className="eg-visually-hidden">Nhập, xuất và điều chỉnh tồn</legend>
                    <label>
                      Quà
                      <select
                        required
                        value={stock.rewardId}
                        onChange={(e) => selectReward(e.target.value)}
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
                        Tồn đầu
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
                        Số lượng nhập (+) hoặc xuất (−)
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
                      Ngưỡng báo sắp hết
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
                    <label className="eg-wide-field">
                      Lý do
                      <textarea
                        required
                        rows={2}
                        maxLength={2000}
                        value={stock.reason}
                        onChange={(e) =>
                          setStock({ ...stock, reason: e.target.value })
                        }
                      />
                    </label>
                    <div className="eg-form-actions">
                      <button type="submit" className="eg-primary-btn">
                        Ghi sổ kho
                      </button>
                    </div>
                  </fieldset>
                </form>
              </section>

              {data.stockMovements.length > 0 && (
                <section className="eg-card">
                  <div className="eg-card-head">
                    <h2>Biến động gần nhất</h2>
                  </div>
                  <DataTable columns={movementColumns} rows={data.stockMovements} />
                </section>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
