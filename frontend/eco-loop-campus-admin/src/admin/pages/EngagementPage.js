import {
  ArrowClockwise,
  ChartBar,
  Coins,
  DownloadSimple,
  Flag,
  Handshake,
  Key,
  PencilSimple,
  Plus,
  Prohibit,
  Users,
  WifiHigh,
} from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import "../styles/engagement.css";
import DataTable from "../components/DataTable";
import Modal from "../components/Modal";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import {
  downloadImpactReport,
  requestBackend,
} from "../services/supabaseStore";

const errors = {
  INVALID_CAMPAIGN:
    "Kiểm tra thời gian bắt đầu, kết thúc và trạng thái chiến dịch.",
  FUNDING_ALREADY_VOIDED: "Chứng từ đã được hủy ghi nhận. Hãy tải lại sổ.",
  CAMPAIGN_HAS_MEMBERS:
    "Chiến dịch đã có người tham gia. Giữ nguyên thời gian và loại rác, hoặc tạo chiến dịch mới.",
  INSUFFICIENT_CAMPAIGN_FUNDS: "Khoản chi vượt tổng tài trợ đã thực nhận.",
  FUNDING_REFERENCE_CONFLICT:
    "Tham chiếu chứng từ đã được dùng cho nội dung khác.",
  INVALID_FUNDING_ENTRY: "Khoản cam kết và thực nhận cần có nhà tài trợ.",
  IMPACT_FACTOR_EXISTS: "Loại rác đã có phiên bản hệ số tại thời điểm này.",
  INVALID_DEVICE_KEY: "Khóa thiết bị không hợp lệ hoặc đã thu hồi.",
  INVALID_MODERATION_STATUS: "Chọn kết quả duyệt là xuất bản hoặc ẩn nội dung.",
  INVALID_OPERATION_INPUT: "Kiểm tra lại các ô đã nhập. Ghi chú hoặc lý do bắt buộc không được để trống.",
};

// What the moderation form shows is what gets saved, whether or not the admin touched it.
const moderationDraft = (message, draft = {}) => ({
  status: draft.status ?? (message.status === "published" ? "hidden" : "published"),
  note: draft.note ?? (message.moderationNote || ""),
});

const KIND_LABEL = { pledge: "Cam kết", receipt: "Thực nhận", expense: "Khoản chi" };
const STATUS_CAMPAIGN = { active: "Đang mở", closed: "Đã đóng" };
const STATUS_GROUP = { active: "Đang mở", archived: "Đã lưu trữ" };
const STATUS_MSG = { pending: "Chờ duyệt", published: "Đã duyệt", hidden: "Đã ẩn" };
const STATUS_DEVICE = { active: "Đang dùng", revoked: "Đã thu hồi" };

const nowLocal = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
const local = (value) =>
  new Date(
    new Date(value).getTime() - new Date(value).getTimezoneOffset() * 60000,
  )
    .toISOString()
    .slice(0, 16);
const money = (v) => Number(v || 0).toLocaleString("vi-VN") + " đ";
const time = (v) =>
  v
    ? new Date(v).toLocaleString("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "Chưa có";

const EMPTY_CAMPAIGN = { startsAt: nowLocal(), endsAt: local(new Date(Date.now() + 7 * 86400000)), status: "active" };
const EMPTY_SPONSOR = { name: "", contact: "" };
const EMPTY_FUNDING = { kind: "receipt" };
const EMPTY_GROUP = { name: "", description: "" };
const EMPTY_FACTOR = { effectiveFrom: nowLocal() };
const EMPTY_DEVICE = { name: "" };

export default function EngagementPage() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("campaigns");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [secret, setSecret] = useState(null);

  // Modal state
  const [campaignModal, setCampaignModal] = useState({ open: false, item: null });
  const [sponsorModal, setSponsorModal] = useState(false);
  const [fundingModal, setFundingModal] = useState(false);
  const [groupModal, setGroupModal] = useState(false);
  const [factorModal, setFactorModal] = useState(false);
  const [deviceModal, setDeviceModal] = useState(false);
  const [voidModal, setVoidModal] = useState({ open: false, entry: null, note: "" });

  // Form state (reset when modal opens)
  const [campaignForm, setCampaignForm] = useState(EMPTY_CAMPAIGN);
  const [sponsorForm, setSponsorForm] = useState(EMPTY_SPONSOR);
  const [fundingForm, setFundingForm] = useState(EMPTY_FUNDING);
  const [groupForm, setGroupForm] = useState(EMPTY_GROUP);
  const [factorForm, setFactorForm] = useState(EMPTY_FACTOR);
  const [deviceForm, setDeviceForm] = useState(EMPTY_DEVICE);
  const [moderationForm, setModerationForm] = useState({});

  const reload = (source) => {
    setLoadError("");
    return requestBackend("/api/admin/engagement")
      .then((r) => { setData(r.data); return r; })
      .catch((e) => { setLoadError(e.message); throw e; });
  };

  useEffect(() => {
    let active = true;
    requestBackend("/api/admin/engagement")
      .then((r) => { if (active) setData(r.data); })
      .catch((e) => { if (active) setLoadError(e.message); });
    return () => { active = false; };
  }, []);

  const run = async (path, body = {}) => {
    setBusy(true);
    try {
      const r = await requestBackend(`/api/admin/engagement${path}`, {
        method: "POST",
        body,
      });
      if (r.deviceKey)
        setSecret({ name: r.data?.name || "Thiết bị đã chọn", key: r.deviceKey });
      await reload();
      return r;
    } catch (e) {
      throw new Error(errors[e.message] || e.message);
    } finally {
      setBusy(false);
    }
  };

  const notify = (message, tone = "success") => setToast({ message, tone });

  const openCampaignModal = (item = null) => {
    setCampaignForm(
      item
        ? { ...item, startsAt: local(item.startsAt), endsAt: local(item.endsAt) }
        : { ...EMPTY_CAMPAIGN, startsAt: nowLocal(), endsAt: local(new Date(Date.now() + 7 * 86400000)) },
    );
    setCampaignModal({ open: true, item });
  };

  const openFundingModal = () => {
    setFundingForm(EMPTY_FUNDING);
    setFundingModal(true);
  };

  const openSponsorModal = () => {
    setSponsorForm(EMPTY_SPONSOR);
    setSponsorModal(true);
  };

  const openGroupModal = () => {
    setGroupForm(EMPTY_GROUP);
    setGroupModal(true);
  };

  const openFactorModal = () => {
    setFactorForm({ ...EMPTY_FACTOR, effectiveFrom: nowLocal() });
    setFactorModal(true);
  };

  const openDeviceModal = () => {
    setDeviceForm(EMPTY_DEVICE);
    setDeviceModal(true);
  };

  const handleCampaignSave = async (e) => {
    e.preventDefault();
    try {
      await run("/campaigns", {
        ...campaignForm,
        startsAt: new Date(campaignForm.startsAt).toISOString(),
        endsAt: new Date(campaignForm.endsAt).toISOString(),
      });
      setCampaignModal({ open: false, item: null });
      notify("Đã lưu chiến dịch.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleSponsorSave = async (e) => {
    e.preventDefault();
    try {
      await run("/sponsors", sponsorForm);
      setSponsorModal(false);
      notify("Đã thêm nhà tài trợ.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleFundingSave = async (e) => {
    e.preventDefault();
    try {
      await run("/funding", fundingForm);
      setFundingModal(false);
      notify("Đã ghi nhận chứng từ.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleGroupSave = async (e) => {
    e.preventDefault();
    try {
      await run("/groups", groupForm);
      setGroupModal(false);
      notify("Đã tạo nhóm.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleFactorSave = async (e) => {
    e.preventDefault();
    try {
      await run("/impact-factors", {
        ...factorForm,
        effectiveFrom: new Date(factorForm.effectiveFrom).toISOString(),
      });
      setFactorModal(false);
      notify("Đã thêm phiên bản hệ số.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleDeviceSave = async (e) => {
    e.preventDefault();
    try {
      await run("/devices", deviceForm);
      setDeviceModal(false);
      notify("Đã đăng ký thiết bị. Lưu khóa bên dưới.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleVoidConfirm = async () => {
    try {
      await run(`/funding/${voidModal.entry.id}/void`, { note: voidModal.note });
      setVoidModal({ open: false, entry: null, note: "" });
      notify("Đã hủy ghi nhận chứng từ.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleModerateSave = async (e, msg) => {
    e.preventDefault();
    try {
      await run(`/messages/${msg.id}/moderate`, moderationDraft(msg, moderationForm[msg.id]));
      setModerationForm((prev) => ({ ...prev, [msg.id]: undefined }));
      notify("Đã lưu kết quả kiểm duyệt.");
    } catch (err) {
      notify(err.message, "danger");
    }
  };

  const handleReload = async () => {
    setBusy(true);
    try {
      await reload();
      notify("Đã tải lại dữ liệu.");
    } catch (err) {
      notify(err.message, "danger");
    } finally {
      setBusy(false);
    }
  };

  const tabs = [
    ["campaigns", Flag, "Chiến dịch"],
    ["funding", Coins, "Tài trợ"],
    ["community", Users, "Cộng đồng"],
    ["impact", ChartBar, "Tác động"],
    ["iot", WifiHigh, "Thiết bị IoT"],
  ];

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Tham gia và đo lường</h1>
          <p>Chiến dịch, tài trợ, cộng đồng và dữ liệu đo được trong trường.</p>
        </div>
        <div className="eg-page-actions">
          <button
            type="button"
            className="eg-secondary-btn"
            disabled={busy}
            onClick={handleReload}
          >
            <ArrowClockwise size={16} aria-hidden="true" />
            Tải lại
          </button>
          {tab === "campaigns" && (
            <button
              type="button"
              className="eg-primary-btn"
              onClick={() => openCampaignModal()}
            >
              <Plus size={16} aria-hidden="true" />
              Tạo chiến dịch
            </button>
          )}
          {tab === "funding" && (
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={openSponsorModal}
            >
              <Handshake size={16} aria-hidden="true" />
              Thêm nhà tài trợ
            </button>
          )}
          {tab === "funding" && (
            <button
              type="button"
              className="eg-primary-btn"
              onClick={openFundingModal}
            >
              <Plus size={16} aria-hidden="true" />
              Ghi nhận chứng từ mới
            </button>
          )}
          {tab === "community" && (
            <button
              type="button"
              className="eg-primary-btn"
              onClick={openGroupModal}
            >
              <Plus size={16} aria-hidden="true" />
              Tạo nhóm
            </button>
          )}
          {tab === "impact" && (
            <>
              <button
                type="button"
                className="eg-secondary-btn"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const result = await downloadImpactReport();
                    const url = URL.createObjectURL(result.blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "ecoloop-impact.csv";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                    notify("Đã tải xuống báo cáo.");
                  } catch (err) {
                    notify(err.message, "danger");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <DownloadSimple size={16} aria-hidden="true" />
                Xuất căn cứ tác động CSV
              </button>
              <button
                type="button"
                className="eg-primary-btn"
                onClick={openFactorModal}
              >
                <Plus size={16} aria-hidden="true" />
                Thêm hệ số CO2
              </button>
            </>
          )}
          {tab === "iot" && (
            <button
              type="button"
              className="eg-primary-btn"
              onClick={openDeviceModal}
            >
              <Plus size={16} aria-hidden="true" />
              Đăng ký thiết bị
            </button>
          )}
        </div>
      </div>

      {toast && (
        <Toast
          message={toast.message}
          tone={toast.tone}
          onClose={() => setToast(null)}
        />
      )}

      <nav className="eg-tab-list" aria-label="Chọn chức năng">
        {tabs.map(([key, Icon, label]) => (
          <button
            key={key}
            type="button"
            className={`eg-tab-button${tab === key ? " is-active" : ""}`}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      {loadError && (
        <div className="eg-alert">
          {loadError}
          <button
            type="button"
            className="eg-small-btn"
            style={{ marginLeft: 12 }}
            onClick={handleReload}
          >
            Thử lại
          </button>
        </div>
      )}

      {!data && !loadError && (
        <div className="eg-card">
          <p className="eg-muted-block">Đang tải dữ liệu…</p>
        </div>
      )}

      {data && (
        <div className="eg-tab-panel">
          {/* ───── Chiến dịch ───── */}
          {tab === "campaigns" && (
            <div className="eg-card">
              <div className="eg-card-head compact">
                <div>
                  <h2>Chiến dịch</h2>
                </div>
              </div>
              {data.campaigns.length === 0 ? (
                <div className="eg-tab-empty">
                  <Flag size={32} weight="thin" aria-hidden="true" />
                  <strong>Chưa có chiến dịch nào</strong>
                  <p>Tạo chiến dịch để thu hút sinh viên tham gia phân loại rác.</p>
                </div>
              ) : (
                <ul className="eg-list">
                  {data.campaigns.map((c) => (
                    <li key={c.id} className="eg-list-item" style={{ flexWrap: "wrap" }}>
                      <div className="eg-list-main" style={{ flex: "1 1 300px" }}>
                        <strong>{c.title}</strong>
                        {c.description && (
                          <span style={{ display: "block", marginTop: 2 }}>{c.description}</span>
                        )}
                        <span style={{ display: "block", marginTop: 4 }}>
                          {time(c.startsAt)} – {time(c.endsAt)}
                        </span>
                        <span style={{ display: "block" }}>
                          {c.participantCount} người tham gia ·{" "}
                          Nhận {money(c.funding.receipt)} · Chi {money(c.funding.expense)}
                        </span>
                        {c.progress.length > 0 && (
                          <span style={{ display: "block", color: "var(--eg-ink-3)", fontSize: 13 }}>
                            {c.progress.map((p) => `${p.quantity} ${p.unit} (${p.submissions} lượt)`).join(", ")}
                          </span>
                        )}
                      </div>
                      <div className="eg-list-actions">
                        <StatusBadge status={c.status}>
                          {STATUS_CAMPAIGN[c.status] || c.status}
                        </StatusBadge>
                        <button
                          type="button"
                          className="eg-small-btn"
                          disabled={busy}
                          aria-label={`Sửa ${c.title}`}
                          onClick={() => openCampaignModal(c)}
                        >
                          <PencilSimple size={14} aria-hidden="true" />
                          Sửa
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* ───── Tài trợ ───── */}
          {tab === "funding" && (
            <div className="eg-stack">
              <div className="eg-card">
                <div className="eg-card-head compact">
                  <div>
                    <h2>Nhà tài trợ</h2>
                    <p className="eg-card-head p">Danh sách tổ chức và cá nhân tài trợ cho chiến dịch.</p>
                  </div>
                </div>
                {data.sponsors.length === 0 ? (
                  <p className="eg-muted-block">Chưa có nhà tài trợ nào.</p>
                ) : (
                  <ul className="eg-list">
                    {data.sponsors.map((s) => (
                      <li key={s.id} className="eg-list-item">
                        <div className="eg-list-main">
                          <strong>{s.name}</strong>
                          {s.contact && <span>{s.contact}</span>}
                        </div>
                        <div className="eg-list-actions">
                          <StatusBadge status={s.status === "active" ? "active" : "inactive"}>
                            {s.status === "active" ? "Đang dùng" : "Tạm ngừng"}
                          </StatusBadge>
                          <button
                            type="button"
                            className={`eg-small-btn${s.status === "active" ? "" : " success"}`}
                            disabled={busy}
                            onClick={() =>
                              run("/sponsors", {
                                ...s,
                                status: s.status === "active" ? "inactive" : "active",
                              }).then(() =>
                                notify(s.status === "active" ? "Đã tạm ngừng nhà tài trợ." : "Đã kích hoạt nhà tài trợ.")
                              ).catch((err) => notify(err.message, "danger"))
                            }
                          >
                            {s.status === "active" ? "Tạm ngừng" : "Kích hoạt"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="eg-card">
                <div className="eg-card-head compact">
                  <div>
                    <h2>Sổ tài trợ</h2>
                    <p>Các khoản được ghi nhận để đối soát chứng từ. Hệ thống không chuyển tiền.</p>
                  </div>
                </div>
                {data.fundingEntries.length === 0 ? (
                  <p className="eg-muted-block">Chưa có chứng từ nào.</p>
                ) : (
                  <DataTable
                    columns={[
                      {
                        key: "createdAt",
                        label: "Thời gian",
                        className: "is-nowrap",
                        render: (f) => time(f.createdAt),
                      },
                      {
                        key: "campaign",
                        label: "Chiến dịch",
                        render: (f) =>
                          data.campaigns.find((c) => c.id === f.campaignId)?.title || "—",
                      },
                      {
                        key: "kind",
                        label: "Loại",
                        render: (f) => KIND_LABEL[f.kind] || f.kind,
                      },
                      {
                        key: "amountVnd",
                        label: "Số tiền",
                        className: "is-right is-nowrap",
                        render: (f) => (
                          <span style={{ fontWeight: 600 }}>{money(f.amountVnd)}</span>
                        ),
                      },
                      {
                        key: "sponsor",
                        label: "Nhà tài trợ",
                        render: (f) => f.sponsorName || "Nội bộ",
                      },
                      {
                        key: "reference",
                        label: "Tham chiếu",
                        render: (f) => (
                          <span>
                            <span className="eg-cell-main">{f.reference || "—"}</span>
                            {f.note && <span className="eg-cell-sub">{f.note}</span>}
                          </span>
                        ),
                      },
                      {
                        key: "status",
                        label: "Trạng thái",
                        render: (f) =>
                          f.voidedAt ? (
                            <span>
                              <StatusBadge status="cancelled">Đã hủy</StatusBadge>
                              <span className="eg-cell-sub">{time(f.voidedAt)}</span>
                            </span>
                          ) : (
                            <StatusBadge status="active">Hợp lệ</StatusBadge>
                          ),
                      },
                      {
                        key: "actions",
                        label: "",
                        className: "is-nowrap",
                        render: (f) =>
                          f.voidedAt ? null : (
                            <button
                              type="button"
                              className="eg-small-btn danger"
                              disabled={busy}
                              onClick={() =>
                                setVoidModal({ open: true, entry: f, note: "" })
                              }
                            >
                              Hủy ghi nhận
                            </button>
                          ),
                      },
                    ]}
                    rows={data.fundingEntries}
                    emptyText="Chưa có chứng từ nào."
                  />
                )}
              </div>
            </div>
          )}

          {/* ───── Cộng đồng ───── */}
          {tab === "community" && (
            <div className="eg-stack">
              <div className="eg-card">
                <div className="eg-card-head compact">
                  <h2>Nhóm cộng đồng</h2>
                </div>
                {data.groups.length === 0 ? (
                  <div className="eg-tab-empty">
                    <Users size={32} weight="thin" aria-hidden="true" />
                    <strong>Chưa có nhóm nào</strong>
                    <p>Tạo nhóm để sinh viên chia sẻ và trao đổi về môi trường.</p>
                  </div>
                ) : (
                  <ul className="eg-list">
                    {data.groups.map((g) => (
                      <li key={g.id} className="eg-list-item">
                        <div className="eg-list-main">
                          <strong>{g.name}</strong>
                          <span>{g.memberCount} thành viên</span>
                        </div>
                        <div className="eg-list-actions">
                          <StatusBadge status={g.status === "active" ? "active" : "archived"}>
                            {STATUS_GROUP[g.status] || g.status}
                          </StatusBadge>
                          <button
                            type="button"
                            className="eg-small-btn"
                            disabled={busy}
                            onClick={() =>
                              run("/groups", {
                                ...g,
                                status: g.status === "active" ? "archived" : "active",
                              }).then(() => notify(g.status === "active" ? "Đã lưu trữ nhóm." : "Đã mở lại nhóm."))
                              .catch((err) => notify(err.message, "danger"))
                            }
                          >
                            {g.status === "active" ? "Lưu trữ" : "Mở lại"}
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {data.messages.length > 0 && (
                <div className="eg-card">
                  <div className="eg-card-head compact">
                    <h2>Nội dung cần kiểm duyệt</h2>
                  </div>
                  <div className="eg-stack">
                    {data.messages.map((m) => (
                      <div key={m.id} className="eg-card" style={{ background: "var(--eg-surface-sunken)" }}>
                        <p style={{ marginBottom: 6, color: "var(--eg-ink-3)", fontSize: 13 }}>
                          <strong style={{ color: "var(--eg-ink)" }}>{m.authorName}</strong>
                          {" · "}
                          {data.groups.find((g) => g.id === m.groupId)?.name}
                          {" · "}
                          {time(m.createdAt)}
                          {" · "}
                          {m.parentId ? "Trao đổi trong bài" : "Bài viết"}
                          {" · "}
                          <StatusBadge status={m.status}>{STATUS_MSG[m.status]}</StatusBadge>
                        </p>
                        <div className="eg-moderation-content">{m.message}</div>
                        <form
                          style={{ marginTop: 12, display: "grid", gap: 10 }}
                          onSubmit={(e) => handleModerateSave(e, m)}
                        >
                          <label>
                            Kết quả duyệt
                            <select
                              value={moderationDraft(m, moderationForm[m.id]).status}
                              onChange={(e) =>
                                setModerationForm((prev) => ({
                                  ...prev,
                                  [m.id]: { ...prev[m.id], status: e.target.value },
                                }))
                              }
                            >
                              <option value="published">Xuất bản</option>
                              <option value="hidden">Ẩn nội dung</option>
                            </select>
                          </label>
                          <label>
                            Ghi chú kiểm duyệt {moderationDraft(m, moderationForm[m.id]).status === "hidden" ? "(bắt buộc khi ẩn)" : "(không bắt buộc)"}
                            <textarea
                              maxLength={2000}
                              required={moderationDraft(m, moderationForm[m.id]).status === "hidden"}
                              value={moderationDraft(m, moderationForm[m.id]).note}
                              onChange={(e) =>
                                setModerationForm((prev) => ({
                                  ...prev,
                                  [m.id]: { ...prev[m.id], note: e.target.value },
                                }))
                              }
                            />
                          </label>
                          <div>
                            <button type="submit" className="eg-small-btn" disabled={busy}>
                              Lưu kiểm duyệt
                            </button>
                          </div>
                        </form>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.messages.length === 0 && data.groups.length > 0 && (
                <div className="eg-muted-block">
                  Không có nội dung nào cần kiểm duyệt.
                </div>
              )}
            </div>
          )}

          {/* ───── Tác động ───── */}
          {tab === "impact" && (
            <div className="eg-stack">
              <div className="eg-card">
                <div className="eg-card-head compact">
                  <h2>Tóm tắt tác động</h2>
                </div>
                <div className="eg-co2-caveat" style={{ marginBottom: 16 }}>
                  Số liệu CO2 được tính từ hệ số do người dùng nhập. Đây là ước tính tham khảo,
                  chưa phải số liệu chính thức.
                  {data.impact.methodology && ` ${data.impact.methodology}`}
                </div>
                <div className="eg-impact-grid">
                  <dl className="eg-impact-stat">
                    <dt>Khối lượng thực nhận</dt>
                    <dd>{data.impact.receivedWeightKg} kg</dd>
                  </dl>
                  <dl className="eg-impact-stat">
                    <dt>CO2 ước tính</dt>
                    <dd>
                      {data.impact.estimatedCo2Kg === null
                        ? "Chưa có hệ số"
                        : `${data.impact.estimatedCo2Kg} kg CO2e`}
                    </dd>
                  </dl>
                  {data.impact.unestimatedWeightKg > 0 && (
                    <dl className="eg-impact-stat">
                      <dt>Vật liệu chưa có hệ số</dt>
                      <dd>{data.impact.unestimatedWeightKg} kg</dd>
                    </dl>
                  )}
                </div>
                {data.impact.confirmedByUnit.length > 0 && (
                  <DataTable
                    columns={[
                      { key: "unit", label: "Đơn vị" },
                      {
                        key: "quantity",
                        label: "Đã xác minh",
                        className: "is-right",
                        render: (q) => `${q.quantity} ${q.unit}`,
                      },
                      {
                        key: "submissions",
                        label: "Số lượt",
                        className: "is-right",
                      },
                    ]}
                    rows={data.impact.confirmedByUnit.map((q) => ({ ...q, id: q.unit }))}
                    emptyText="Chưa có dữ liệu xác minh."
                  />
                )}
              </div>

              <div className="eg-card">
                <div className="eg-card-head compact">
                  <h2>Hệ số CO2 theo vật liệu</h2>
                </div>
                {data.impactFactors.length === 0 ? (
                  <p className="eg-muted-block">Thêm phiên bản hệ số để tính ước tính CO2 theo từng loại vật liệu.</p>
                ) : (
                  <DataTable
                    columns={[
                      { key: "wasteTypeName", label: "Vật liệu" },
                      {
                        key: "kgCo2PerKg",
                        label: "kg CO2e/kg",
                        className: "is-right",
                        render: (f) => f.kgCo2PerKg,
                      },
                      {
                        key: "effectiveFrom",
                        label: "Có hiệu lực từ",
                        className: "is-nowrap",
                        render: (f) => time(f.effectiveFrom),
                      },
                      {
                        key: "source",
                        label: "Nguồn",
                        render: (f) => (
                          <span>
                            {f.methodology && <span className="eg-cell-main">{f.methodology}</span>}
                            {f.sourceUrl && (
                              <a
                                className="eg-cell-sub"
                                href={f.sourceUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Xem nguồn
                              </a>
                            )}
                          </span>
                        ),
                      },
                    ]}
                    rows={data.impactFactors}
                    emptyText="Chưa có hệ số."
                  />
                )}
              </div>

              {data.impact.receipts.length > 0 && (
                <div className="eg-card">
                  <div className="eg-card-head compact">
                    <h2>Căn cứ khối lượng thực nhận</h2>
                  </div>
                  <DataTable
                    columns={[
                      { key: "wasteTypeName", label: "Vật liệu" },
                      {
                        key: "receivedWeightKg",
                        label: "Khối lượng (kg)",
                        className: "is-right",
                      },
                      {
                        key: "receivedAt",
                        label: "Thời gian",
                        className: "is-nowrap",
                        render: (r) => time(r.receivedAt),
                      },
                      {
                        key: "factorId",
                        label: "Hệ số áp dụng",
                        render: (r) =>
                          r.factorId ? `Phiên bản ${r.factorId}` : (
                            <span style={{ color: "var(--eg-warn)" }}>Chưa có hệ số</span>
                          ),
                      },
                    ]}
                    rows={data.impact.receipts}
                    emptyText="Chưa có dữ liệu."
                  />
                </div>
              )}
            </div>
          )}

          {/* ───── Thiết bị IoT ───── */}
          {tab === "iot" && (
            <div className="eg-stack">
              {secret && (
                <div className="eg-device-key" role="status">
                  <strong>Khóa mới · {secret.name}</strong>
                  <p>Lưu khóa vào thiết bị ngay. Khóa chỉ hiển thị trong phiên thao tác này.</p>
                  <code>{secret.key}</code>
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="eg-small-btn"
                      onClick={() => setSecret(null)}
                    >
                      Ẩn khóa
                    </button>
                  </div>
                </div>
              )}

              <div className="eg-card">
                <div className="eg-card-head compact">
                  <div>
                    <h2>Thiết bị đã đăng ký</h2>
                    <p>Số đo cập nhật độ đầy và cảnh báo vận hành. Điểm vẫn cần giao dịch được xác minh.</p>
                  </div>
                </div>
                {data.devices.length === 0 ? (
                  <div className="eg-tab-empty">
                    <WifiHigh size={32} weight="thin" aria-hidden="true" />
                    <strong>Chưa có thiết bị nào</strong>
                    <p>Đăng ký thiết bị IoT để theo dõi mức độ đầy của thùng rác.</p>
                  </div>
                ) : (
                  <DataTable
                    columns={[
                      {
                        key: "name",
                        label: "Thiết bị",
                        render: (d) => (
                          <span>
                            <span className="eg-cell-main">{d.name}</span>
                            <span className="eg-cell-sub">
                              {data.bins.find((b) => b.id === d.binId)?.name || "—"}
                            </span>
                          </span>
                        ),
                      },
                      {
                        key: "status",
                        label: "Trạng thái",
                        render: (d) => (
                          <StatusBadge status={d.status === "active" ? "active" : "cancelled"}>
                            {STATUS_DEVICE[d.status] || d.status}
                          </StatusBadge>
                        ),
                      },
                      {
                        key: "lastSeenAt",
                        label: "Nhận gần nhất",
                        className: "is-nowrap",
                        render: (d) => time(d.lastSeenAt),
                      },
                      {
                        key: "lastRecordedAt",
                        label: "Đo gần nhất",
                        className: "is-nowrap",
                        render: (d) => time(d.lastRecordedAt),
                      },
                      {
                        key: "keyVersion",
                        label: "Khóa",
                        render: (d) => `v${d.keyVersion} · seq ${d.lastSequence ?? "—"}`,
                      },
                      {
                        key: "actions",
                        label: "",
                        className: "is-nowrap",
                        render: (d) => (
                          <div className="eg-table-actions">
                            <button
                              type="button"
                              className="eg-small-btn"
                              disabled={busy}
                              aria-label={`Xoay khóa ${d.name}`}
                              onClick={() =>
                                run(`/devices/${d.id}/rotate-key`)
                                  .then(() => notify(`Đã xoay khóa ${d.name}.`))
                                  .catch((err) => notify(err.message, "danger"))
                              }
                            >
                              <Key size={13} aria-hidden="true" /> Xoay khóa
                            </button>
                            <button
                              type="button"
                              className="eg-small-btn danger"
                              disabled={busy || d.status === "revoked"}
                              aria-label={`Thu hồi ${d.name}`}
                              onClick={() =>
                                run(`/devices/${d.id}/revoke`)
                                  .then(() => notify(`Đã thu hồi ${d.name}.`))
                                  .catch((err) => notify(err.message, "danger"))
                              }
                            >
                              <Prohibit size={13} aria-hidden="true" /> Thu hồi
                            </button>
                          </div>
                        ),
                      },
                    ]}
                    rows={data.devices}
                    emptyText="Chưa có thiết bị."
                  />
                )}
              </div>

              {data.readings.length > 0 && (
                <div className="eg-card">
                  <div className="eg-card-head compact">
                    <h2>Số đo gần nhất</h2>
                  </div>
                  <DataTable
                    columns={[
                      { key: "deviceName", label: "Thiết bị" },
                      {
                        key: "fullness",
                        label: "Độ đầy",
                        className: "is-right",
                        render: (r) => `${r.fullness}%`,
                      },
                      {
                        key: "battery",
                        label: "Pin",
                        className: "is-right",
                        render: (r) => (r.battery != null ? `${r.battery}%` : "—"),
                      },
                      {
                        key: "weightKg",
                        label: "Khối lượng",
                        className: "is-right",
                        render: (r) => (r.weightKg != null ? `${r.weightKg} kg` : "—"),
                      },
                      {
                        key: "recordedAt",
                        label: "Thời gian",
                        className: "is-nowrap",
                        render: (r) => time(r.recordedAt),
                      },
                      {
                        key: "applied",
                        label: "Trạng thái",
                        render: (r) =>
                          r.applied ? (
                            <StatusBadge status="active">Đã áp dụng</StatusBadge>
                          ) : (
                            <StatusBadge status="read">Chỉ lưu lịch sử</StatusBadge>
                          ),
                      },
                    ]}
                    rows={data.readings}
                    emptyText="Chưa có số đo."
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══ Modal: Tạo / sửa chiến dịch ═══ */}
      <Modal
        open={campaignModal.open}
        title={campaignModal.item ? "Sửa chiến dịch" : "Tạo chiến dịch"}
        onClose={() => setCampaignModal({ open: false, item: null })}
      >
        <form className="eg-form is-single" onSubmit={handleCampaignSave}>
          <label>
            Tên chiến dịch
            <input
              required
              maxLength={200}
              value={campaignForm.title || ""}
              onChange={(e) => setCampaignForm({ ...campaignForm, title: e.target.value })}
            />
          </label>
          <label className="eg-wide-field">
            Mô tả chiến dịch
            <textarea
              maxLength={2000}
              value={campaignForm.description || ""}
              onChange={(e) =>
                setCampaignForm({ ...campaignForm, description: e.target.value })
              }
            />
          </label>
          <label>
            Bắt đầu
            <input
              required
              type="datetime-local"
              value={campaignForm.startsAt || ""}
              onChange={(e) =>
                setCampaignForm({ ...campaignForm, startsAt: e.target.value })
              }
            />
          </label>
          <label>
            Kết thúc
            <input
              required
              type="datetime-local"
              value={campaignForm.endsAt || ""}
              onChange={(e) =>
                setCampaignForm({ ...campaignForm, endsAt: e.target.value })
              }
            />
          </label>
          <label>
            Loại rác áp dụng
            <select
              value={campaignForm.wasteTypeId || ""}
              onChange={(e) =>
                setCampaignForm({ ...campaignForm, wasteTypeId: e.target.value })
              }
            >
              <option value="">Tất cả loại rác</option>
              {data && data.wasteTypes.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          <label>
            Trạng thái chiến dịch
            <select
              required
              value={campaignForm.status || "active"}
              onChange={(e) =>
                setCampaignForm({ ...campaignForm, status: e.target.value })
              }
            >
              <option value="active">Đang mở</option>
              <option value="closed">Đã đóng</option>
            </select>
          </label>
          <div className="eg-form-actions eg-wide-field">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setCampaignModal({ open: false, item: null })}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              {campaignModal.item ? "Lưu chiến dịch" : "Tạo chiến dịch"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Thêm nhà tài trợ ═══ */}
      <Modal
        open={sponsorModal}
        title="Thêm nhà tài trợ"
        onClose={() => setSponsorModal(false)}
      >
        <form className="eg-form is-single" onSubmit={handleSponsorSave}>
          <label>
            Tên nhà tài trợ
            <input
              required
              maxLength={200}
              value={sponsorForm.name}
              onChange={(e) => setSponsorForm({ ...sponsorForm, name: e.target.value })}
            />
          </label>
          <label>
            Đầu mối liên hệ
            <input
              maxLength={200}
              value={sponsorForm.contact || ""}
              onChange={(e) =>
                setSponsorForm({ ...sponsorForm, contact: e.target.value })
              }
            />
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setSponsorModal(false)}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Thêm nhà tài trợ
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Ghi nhận chứng từ ═══ */}
      <Modal
        open={fundingModal}
        title="Ghi nhận tài trợ / chi"
        onClose={() => setFundingModal(false)}
      >
        <form className="eg-form is-single" onSubmit={handleFundingSave}>
          <label>
            Chiến dịch nhận tài trợ
            <select
              required
              value={fundingForm.campaignId || ""}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, campaignId: e.target.value })
              }
            >
              <option value="">Chọn…</option>
              {data && data.campaigns.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </label>
          <label>
            Nhà tài trợ
            <select
              value={fundingForm.sponsorId || ""}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, sponsorId: e.target.value })
              }
            >
              <option value="">Nội bộ / không có nhà tài trợ</option>
              {data &&
                data.sponsors
                  .filter((s) => s.status === "active")
                  .map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
            </select>
          </label>
          <label>
            Loại chứng từ
            <select
              required
              value={fundingForm.kind || "receipt"}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, kind: e.target.value })
              }
            >
              <option value="pledge">Cam kết</option>
              <option value="receipt">Thực nhận</option>
              <option value="expense">Khoản chi</option>
            </select>
          </label>
          <label>
            Số tiền (VND)
            <input
              required
              type="number"
              min={1}
              max={1000000000000}
              step={1}
              value={fundingForm.amountVnd || ""}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, amountVnd: Number(e.target.value) })
              }
            />
          </label>
          <label>
            Mã tham chiếu chứng từ
            <input
              required
              maxLength={120}
              value={fundingForm.reference || ""}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, reference: e.target.value })
              }
            />
          </label>
          <label>
            Nội dung / căn cứ
            <textarea
              maxLength={2000}
              value={fundingForm.note || ""}
              onChange={(e) =>
                setFundingForm({ ...fundingForm, note: e.target.value })
              }
            />
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setFundingModal(false)}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Ghi nhận tài trợ / chi
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Tạo nhóm cộng đồng ═══ */}
      <Modal
        open={groupModal}
        title="Tạo nhóm cộng đồng"
        onClose={() => setGroupModal(false)}
      >
        <form className="eg-form is-single" onSubmit={handleGroupSave}>
          <label>
            Tên nhóm
            <input
              required
              maxLength={200}
              value={groupForm.name}
              onChange={(e) => setGroupForm({ ...groupForm, name: e.target.value })}
            />
          </label>
          <label>
            Giới thiệu nhóm
            <textarea
              maxLength={2000}
              value={groupForm.description || ""}
              onChange={(e) =>
                setGroupForm({ ...groupForm, description: e.target.value })
              }
            />
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setGroupModal(false)}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Tạo nhóm cộng đồng
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Thêm hệ số CO2 ═══ */}
      <Modal
        open={factorModal}
        title="Thêm phiên bản hệ số CO2"
        onClose={() => setFactorModal(false)}
      >
        <form className="eg-form is-single" onSubmit={handleFactorSave}>
          <label>
            Vật liệu
            <select
              required
              value={factorForm.wasteTypeId || ""}
              onChange={(e) =>
                setFactorForm({ ...factorForm, wasteTypeId: e.target.value })
              }
            >
              <option value="">Chọn…</option>
              {data && data.wasteTypes.map((w) => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </label>
          <label>
            kg CO2e / kg vật liệu
            <input
              required
              type="number"
              min={0}
              max={100000}
              step="0.000001"
              value={factorForm.kgCo2PerKg || ""}
              onChange={(e) =>
                setFactorForm({ ...factorForm, kgCo2PerKg: e.target.value })
              }
            />
          </label>
          <label>
            Nguồn tham khảo
            <input
              type="url"
              maxLength={500}
              value={factorForm.sourceUrl || ""}
              onChange={(e) =>
                setFactorForm({ ...factorForm, sourceUrl: e.target.value })
              }
            />
          </label>
          <label>
            Phương pháp và phạm vi áp dụng
            <textarea
              maxLength={2000}
              value={factorForm.methodology || ""}
              onChange={(e) =>
                setFactorForm({ ...factorForm, methodology: e.target.value })
              }
            />
          </label>
          <label>
            Có hiệu lực từ
            <input
              required
              type="datetime-local"
              value={factorForm.effectiveFrom || ""}
              onChange={(e) =>
                setFactorForm({ ...factorForm, effectiveFrom: e.target.value })
              }
            />
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setFactorModal(false)}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Thêm phiên bản hệ số
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Đăng ký thiết bị IoT ═══ */}
      <Modal
        open={deviceModal}
        title="Đăng ký thiết bị IoT"
        onClose={() => setDeviceModal(false)}
      >
        <form className="eg-form is-single" onSubmit={handleDeviceSave}>
          <label>
            Tên thiết bị
            <input
              required
              maxLength={200}
              value={deviceForm.name}
              onChange={(e) => setDeviceForm({ ...deviceForm, name: e.target.value })}
            />
          </label>
          <label>
            Trạm gắn thiết bị
            <select
              required
              value={deviceForm.binId || ""}
              onChange={(e) =>
                setDeviceForm({ ...deviceForm, binId: e.target.value })
              }
            >
              <option value="">Chọn…</option>
              {data && data.bins.map((b) => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-secondary-btn"
              onClick={() => setDeviceModal(false)}
            >
              Hủy
            </button>
            <button type="submit" className="eg-primary-btn" disabled={busy}>
              Đăng ký thiết bị
            </button>
          </div>
        </form>
      </Modal>

      {/* ═══ Modal: Xác nhận hủy ghi nhận chứng từ ═══ */}
      <Modal
        open={voidModal.open}
        title="Hủy ghi nhận chứng từ"
        onClose={() => setVoidModal({ open: false, entry: null, note: "" })}
      >
        {voidModal.entry && (
          <div style={{ display: "grid", gap: 16 }}>
            <p style={{ color: "var(--eg-ink-2)" }}>
              Chứng từ <strong>{voidModal.entry.reference}</strong> ·{" "}
              {money(voidModal.entry.amountVnd)} · {KIND_LABEL[voidModal.entry.kind]} sẽ bị hủy.
              Thao tác này không thể hoàn tác.
            </p>
            <label style={{ display: "grid", gap: 5, fontSize: 13, fontWeight: 500, color: "var(--eg-ink-2)" }}>
              Lý do hủy ghi nhận chứng từ
              <textarea
                required
                maxLength={2000}
                value={voidModal.note}
                onChange={(e) =>
                  setVoidModal({ ...voidModal, note: e.target.value })
                }
              />
            </label>
            <div className="eg-form-actions">
              <button
                type="button"
                className="eg-secondary-btn"
                onClick={() => setVoidModal({ open: false, entry: null, note: "" })}
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                className="eg-danger-btn"
                disabled={busy || !voidModal.note.trim()}
                onClick={handleVoidConfirm}
              >
                Xác nhận hủy ghi nhận
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
