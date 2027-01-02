import { ArrowClockwise } from "@phosphor-icons/react";
import { useCallback, useEffect, useRef, useState } from "react";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import UserAvatar from "../components/UserAvatar";
import {
  listMoments,
  moderateMoment,
  MOMENT_REASON_MAX,
  MOMENT_REASON_MIN,
  MOMENT_REPORT_REASONS,
  removeMoment,
} from "../services/momentsStore";
import "../styles/moments.css";

const TABS = [
  ["reported", "Bị báo cáo"],
  ["published", "Đang hiện"],
  ["hidden", "Đã ẩn"],
];
const EMPTY_TEXT = {
  reported: "Không có bài nào đang chờ xem.",
  published: "Chưa có bài nào đang hiện.",
  hidden: "Chưa ẩn bài nào.",
};
// held dùng chung màu với việc đang chờ duyệt.
const BADGES = {
  published: ["published", "Đang hiện"],
  held: ["pending", "Tự ẩn, chờ xem"],
  hidden: ["rejected", "Đã ẩn"],
};
const EMPTY_PAGE = { items: [], nextCursor: null };

const dateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const reasonLabel = reason => MOMENT_REPORT_REASONS[reason] || MOMENT_REPORT_REASONS.other;

/** "Không phù hợp (2), Lộ thông tin riêng (1)" */
function summarizeReports(reports) {
  const totals = new Map();
  reports.forEach(({ reason }) => totals.set(reasonLabel(reason), (totals.get(reasonLabel(reason)) || 0) + 1));
  return [...totals].sort((a, b) => b[1] - a[1]).map(([label, total]) => `${label} (${total})`).join(", ");
}

function MomentBadge({ status }) {
  const [tone, label] = BADGES[status] || [status, status];
  return <StatusBadge status={tone}>{label}</StatusBadge>;
}

export default function MomentsPage() {
  const [tab, setTab] = useState("reported");
  const [page, setPage] = useState(EMPTY_PAGE);
  const [counts, setCounts] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [viewed, setViewed] = useState(null);
  // Ẩn và xoá đều hỏi lý do trong cùng một hộp thoại: { action: "hide" | "remove", moment }.
  const [asking, setAsking] = useState(null);
  const [reason, setReason] = useState("");
  const [actionError, setActionError] = useState("");
  // Chỉ nhận câu trả lời của lần tải mới nhất, để đổi mục nhanh không hiện nhầm danh sách.
  const ticketRef = useRef(0);

  const load = useCallback(async (status, before = "") => {
    const ticket = ++ticketRef.current;
    setLoading(true);
    setLoadError("");
    try {
      const result = await listMoments(status, before);
      if (ticket !== ticketRef.current) return;
      setCounts(result.counts);
      setPage(current => ({
        items: before ? [...current.items, ...result.items.filter(item => !current.items.some(old => old.id === item.id))] : result.items,
        nextCursor: result.nextCursor,
      }));
    } catch (error) {
      if (ticket === ticketRef.current) setLoadError(error.message);
    } finally {
      if (ticket === ticketRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setPage(EMPTY_PAGE);
    load(tab);
    return () => { ticketRef.current += 1; };
  }, [load, tab]);

  const closeAsking = useCallback(() => setAsking(null), []);
  const closeViewed = useCallback(() => setViewed(null), []);

  const ask = (action, moment) => {
    setViewed(null);
    setReason("");
    setActionError("");
    setAsking({ action, moment });
  };

  const publish = async moment => {
    setBusy(true);
    try {
      await moderateMoment(moment.id, "published");
      setViewed(null);
      setToast({ message: moment.status === "published" ? `Đã giữ bài của ${moment.author.name}.` : `Bài của ${moment.author.name} đã hiện lại.` });
      await load(tab);
    } catch (error) {
      setToast({ message: error.message, tone: "danger" });
    } finally {
      setBusy(false);
    }
  };

  const confirm = async event => {
    event.preventDefault();
    const { action, moment } = asking;
    setBusy(true);
    setActionError("");
    try {
      if (action === "remove") await removeMoment(moment.id, reason.trim());
      else await moderateMoment(moment.id, "hidden", reason.trim());
      setAsking(null);
      setToast({ message: action === "remove" ? `Đã xoá bài của ${moment.author.name}.` : `Đã ẩn bài của ${moment.author.name}.` });
      await load(tab);
    } catch (error) {
      setActionError(error.message);
    } finally {
      setBusy(false);
    }
  };

  const actionsFor = moment => {
    const name = moment.author.name;
    return (
      <>
        {moment.status !== "published" ? (
          <button type="button" className="eg-small-btn success" disabled={busy} aria-label={`Cho hiện lại bài của ${name}`} onClick={() => publish(moment)}>Cho hiện lại</button>
        ) : tab === "reported" ? (
          <button type="button" className="eg-small-btn success" disabled={busy} aria-label={`Giữ bài của ${name}`} onClick={() => publish(moment)}>Giữ bài</button>
        ) : null}
        {moment.status !== "hidden" && (
          <button type="button" className="eg-small-btn" disabled={busy} aria-label={`Ẩn bài của ${name}`} onClick={() => ask("hide", moment)}>Ẩn</button>
        )}
        <button type="button" className="eg-small-btn danger" disabled={busy} aria-label={`Xoá bài của ${name}`} onClick={() => ask("remove", moment)}>Xoá</button>
      </>
    );
  };

  const columns = [
    {
      key: "moment",
      label: "Bài đăng",
      render: moment => (
        <div className="eg-moment-cell">
          <button type="button" className="eg-moment-thumb" aria-label={`Xem bài của ${moment.author.name}`} onClick={() => setViewed(moment)}>
            <img src={moment.imageUrl} alt={`Ảnh của ${moment.author.name}`} loading="lazy" />
          </button>
          <div>
            <strong className="eg-cell-main">{moment.author.name}</strong>
            {moment.author.group && <span className="eg-cell-sub">{moment.author.group}</span>}
            {moment.caption && <span className="eg-moment-caption">{moment.caption}</span>}
          </div>
        </div>
      ),
    },
    {
      key: "reports",
      label: tab === "hidden" ? "Lý do ẩn" : "Báo cáo",
      render: moment => {
        if (tab === "hidden") {
          return (
            <span className="eg-text-cell">
              {moment.moderationNote}
              {moment.moderatedByName && <span className="eg-cell-sub">{moment.moderatedByName}</span>}
            </span>
          );
        }
        if (!moment.reports.length) return <span className="eg-cell-muted">Không có</span>;
        return (
          <span className="eg-text-cell">
            {moment.reports.length} báo cáo
            <span className="eg-cell-sub">{summarizeReports(moment.reports)}</span>
          </span>
        );
      },
    },
    { key: "status", label: "Trạng thái", render: moment => <MomentBadge status={moment.status} /> },
    { key: "createdAt", label: "Đăng lúc", className: "is-nowrap", render: moment => dateFormatter.format(new Date(moment.createdAt)) },
    { key: "actions", label: "", render: moment => <div className="eg-table-actions">{actionsFor(moment)}</div> },
  ];

  const removing = asking?.action === "remove";

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Khoảnh khắc</h1>
          <p>Bài mọi người chia sẻ trên app. Bài bị 3 người báo cáo sẽ tự ẩn và chờ xem ở đây.</p>
        </div>
        <div className="eg-page-actions">
          <button type="button" className="eg-secondary-btn" disabled={loading || busy} onClick={() => load(tab)}>
            <ArrowClockwise size={16} aria-hidden="true" />
            Tải lại
          </button>
        </div>
      </div>

      {loadError && (
        <section className="eg-alert has-action" role="alert">
          <span>{loadError}</span>
          <button type="button" className="eg-small-btn" onClick={() => load(tab)}>Thử lại</button>
        </section>
      )}

      <nav className="eg-tab-list" aria-label="Chọn nhóm bài">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" className={`eg-tab-button${tab === key ? " is-active" : ""}`} aria-pressed={tab === key} onClick={() => setTab(key)}>
            {label}
            {counts && (key === "reported" && counts.reported
              ? <> <span className="eg-tab-badge">{counts.reported}</span></>
              : <> <span className="eg-moment-count">{counts[key].toLocaleString("vi-VN")}</span></>)}
          </button>
        ))}
      </nav>

      <section className="eg-card eg-moment-list">
        <DataTable columns={columns} rows={page.items} loading={loading} emptyText={loadError ? "Chưa tải được danh sách." : EMPTY_TEXT[tab]} />
        {page.nextCursor && (
          <div className="eg-moment-more">
            <button type="button" className="eg-secondary-btn" disabled={loading} onClick={() => load(tab, page.nextCursor)}>
              {loading ? "Đang tải…" : "Tải thêm bài cũ hơn"}
            </button>
          </div>
        )}
      </section>

      <Modal open={Boolean(viewed)} title={viewed ? `Bài của ${viewed.author.name}` : ""} onClose={closeViewed}>
        {viewed && (
          <div className="eg-moment-detail">
            <img className="eg-moment-photo" src={viewed.imageUrl} alt={`Ảnh của ${viewed.author.name}`} />
            {viewed.caption && <blockquote className="eg-quote">{viewed.caption}</blockquote>}
            <dl className="eg-fact-list">
              <div>
                <dt>Người đăng</dt>
                <dd className="eg-moment-author">
                  <UserAvatar name={viewed.author.name} url={viewed.author.avatarUrl} size={28} />
                  <span>{viewed.author.name}{viewed.author.group && <small>{viewed.author.group}</small>}</span>
                </dd>
              </div>
              <div><dt>Trạng thái</dt><dd><MomentBadge status={viewed.status} /></dd></div>
              <div><dt>Đăng lúc</dt><dd>{dateFormatter.format(new Date(viewed.createdAt))}</dd></div>
              <div><dt>Lượt thích</dt><dd>{viewed.likeCount.toLocaleString("vi-VN")}</dd></div>
              {viewed.moderatedAt && (
                <div>
                  <dt>Kiểm duyệt gần nhất</dt>
                  <dd>{dateFormatter.format(new Date(viewed.moderatedAt))}{viewed.moderatedByName && <small>{viewed.moderatedByName}</small>}</dd>
                </div>
              )}
              {viewed.moderationNote && <div><dt>Lý do ẩn</dt><dd>{viewed.moderationNote}</dd></div>}
            </dl>
            {viewed.reports.length > 0 && (
              <div>
                <h3 className="eg-moment-reports-title">{viewed.reports.length} báo cáo</h3>
                <ul className="eg-moment-reports">
                  {viewed.reports.map((report, index) => (
                    <li key={index}>
                      <strong>{reasonLabel(report.reason)}</strong>
                      {report.note && <p>{report.note}</p>}
                      <small><span>{report.reporterName}</span>, {dateFormatter.format(new Date(report.createdAt))}</small>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="eg-form-actions">{actionsFor(viewed)}</div>
          </div>
        )}
      </Modal>

      <Modal open={Boolean(asking)} title={asking ? `${removing ? "Xoá" : "Ẩn"} bài của ${asking.moment.author.name}` : ""} onClose={closeAsking}>
        {asking && (
          <form className="eg-form is-single" onSubmit={confirm}>
            <p className="eg-moment-explain">
              {removing
                ? "Ảnh, lời kể, lượt thích và báo cáo sẽ mất hẳn, không lấy lại được. Nếu còn phân vân, hãy ẩn bài."
                : "Mọi người sẽ không thấy bài này nữa. Bạn có thể cho hiện lại sau."}
            </p>
            {actionError && <div className="eg-alert" role="alert">{actionError}</div>}
            <label>
              Lý do, người đăng sẽ đọc được
              <textarea
                rows={3}
                required
                maxLength={MOMENT_REASON_MAX}
                value={reason}
                placeholder="Ví dụ: ảnh có mặt người khác chưa đồng ý"
                onChange={event => setReason(event.target.value)}
              />
            </label>
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" onClick={closeAsking}>Huỷ</button>
              <button type="submit" className={removing ? "eg-danger-btn" : "eg-primary-btn"} disabled={busy || reason.trim().length < MOMENT_REASON_MIN}>
                {removing ? "Xoá hẳn" : "Ẩn bài"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Toast message={toast?.message} tone={toast?.tone} onClose={() => setToast(null)} />
    </div>
  );
}
