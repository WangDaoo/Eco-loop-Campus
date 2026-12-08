import { useEffect, useState } from "react";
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
};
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
const money = (value) => Number(value || 0).toLocaleString("vi-VN") + " đ";
const time = (value) =>
  value ? new Date(value).toLocaleString("vi-VN") : "Chưa có";

function EntityForm({ title, fields, initial = {}, busy, save }) {
  const [value, setValue] = useState(initial);
  return (
    <form
      className="eg-form"
      onSubmit={(e) => {
        e.preventDefault();
        save(value);
      }}
    >
      <fieldset disabled={busy} style={{ display: "grid", gap: 12, border: 0 }}>
        <legend>{title}</legend>
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            {f.options ? (
              <select
                required={f.required !== false}
                value={value[f.key] || ""}
                onChange={(e) =>
                  setValue({ ...value, [f.key]: e.target.value })
                }
              >
                <option value="">Chọn…</option>
                {f.options.map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            ) : f.type === "textarea" ? (
              <textarea
                required={f.required !== false}
                maxLength={2000}
                value={value[f.key] || ""}
                onChange={(e) =>
                  setValue({ ...value, [f.key]: e.target.value })
                }
              />
            ) : (
              <input
                required={f.required !== false}
                type={f.type || "text"}
                min={f.min}
                max={f.max}
                step={f.step}
                maxLength={f.maxLength || 200}
                value={value[f.key] ?? ""}
                onChange={(e) =>
                  setValue({
                    ...value,
                    [f.key]:
                      f.type === "number"
                        ? Number(e.target.value)
                        : e.target.value,
                  })
                }
              />
            )}
          </label>
        ))}
        <button type="submit">{title}</button>
      </fieldset>
    </form>
  );
}

export default function EngagementPage() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("campaigns");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [secret, setSecret] = useState(null);
  const [editing, setEditing] = useState(null);
  const [formVersion, setFormVersion] = useState(0);
  const [voidNote, setVoidNote] = useState("");
  useEffect(() => {
    let active = true;
    requestBackend("/api/admin/engagement")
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
  const run = async (path, body = {}) => {
    setBusy(true);
    setMessage("");
    try {
      const r = await requestBackend(`/api/admin/engagement${path}`, {
        method: "POST",
        body,
      });
      if (r.deviceKey)
        setSecret({
          name: r.data?.name || "Thiết bị đã chọn",
          key: r.deviceKey,
        });
      setData((await requestBackend("/api/admin/engagement")).data);
      setFormVersion((n) => n + 1);
      setEditing(null);
      setMessage("Đã lưu.");
    } catch (e) {
      setMessage(errors[e.message] || e.message);
    } finally {
      setBusy(false);
    }
  };
  const optionRows = (rows) => rows.map((r) => [r.id, r.name || r.title]);
  return (
    <div className="eg-page eg-daily-tools">
      <h1>Tham gia và đo lường</h1>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          void (async () => {
            setBusy(true);
            try {
              setData((await requestBackend("/api/admin/engagement")).data);
              setMessage("Đã tải lại dữ liệu.");
            } catch (e) {
              setMessage(e.message);
            } finally {
              setBusy(false);
            }
          })()
        }
      >
        Tải lại dữ liệu
      </button>
      <p>Chiến dịch, tài trợ, cộng đồng và dữ liệu đo được trong trường.</p>
      <div role="group" aria-label="Chọn chức năng">
        {[
          ["campaigns", "Chiến dịch"],
          ["funding", "Tài trợ"],
          ["community", "Cộng đồng"],
          ["impact", "Tác động"],
          ["iot", "Thiết bị IoT"],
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
      {!data ? (
        <p>Đang tải dữ liệu…</p>
      ) : (
        <>
          {tab === "campaigns" && (
            <section className="eg-card">
              <h2>Chiến dịch</h2>
              <EntityForm
                key={`campaign-${editing?.id || formVersion}`}
                title={editing ? "Lưu chiến dịch" : "Tạo chiến dịch"}
                busy={busy}
                initial={
                  editing
                    ? {
                        ...editing,
                        startsAt: local(editing.startsAt),
                        endsAt: local(editing.endsAt),
                      }
                    : {
                        startsAt: nowLocal(),
                        endsAt: local(new Date(Date.now() + 7 * 86400000)),
                        status: "active",
                      }
                }
                save={(v) =>
                  run("/campaigns", {
                    ...v,
                    startsAt: new Date(v.startsAt).toISOString(),
                    endsAt: new Date(v.endsAt).toISOString(),
                  })
                }
                fields={[
                  { key: "title", label: "Tên chiến dịch" },
                  {
                    key: "description",
                    label: "Mô tả chiến dịch",
                    type: "textarea",
                  },
                  { key: "startsAt", label: "Bắt đầu", type: "datetime-local" },
                  { key: "endsAt", label: "Kết thúc", type: "datetime-local" },
                  {
                    key: "wasteTypeId",
                    label: "Loại rác áp dụng",
                    required: false,
                    options: optionRows(data.wasteTypes),
                  },
                  {
                    key: "status",
                    label: "Trạng thái chiến dịch",
                    options: [
                      ["active", "Đang mở"],
                      ["closed", "Đã đóng"],
                    ],
                  },
                ]}
              />
              {editing && (
                <button type="button" onClick={() => setEditing(null)}>
                  Hủy sửa
                </button>
              )}
              {data.campaigns.map((c) => (
                <article className="eg-card" key={c.id}>
                  <h3>{c.title}</h3>
                  <p>{c.description}</p>
                  <p>
                    {time(c.startsAt)} – {time(c.endsAt)} ·{" "}
                    {c.status === "active" ? "Đang mở" : "Đã đóng"}
                  </p>
                  <p>
                    {c.participantCount} người từng tham gia ·{" "}
                    {c.activeParticipantCount} đang tham gia
                  </p>
                  <ul>
                    {c.progress.map((p) => (
                      <li key={p.unit}>
                        {p.quantity} {p.unit} · {p.submissions} lượt đã xác nhận
                      </li>
                    ))}
                  </ul>
                  <p>
                    Thực nhận {money(c.funding.receipt)} · Đã chi{" "}
                    {money(c.funding.expense)}
                  </p>
                  <button
                    disabled={busy}
                    type="button"
                    onClick={() => setEditing(c)}
                  >
                    Sửa {c.title}
                  </button>
                </article>
              ))}
            </section>
          )}
          {tab === "funding" && (
            <section className="eg-card">
              <h2>Nhà tài trợ và sổ tài trợ</h2>
              <p>
                Các khoản được ghi nhận để đối soát chứng từ. Hệ thống không
                chuyển tiền.
              </p>
              <EntityForm
                key={`sponsor-${formVersion}`}
                title="Thêm nhà tài trợ"
                busy={busy}
                fields={[
                  { key: "name", label: "Tên nhà tài trợ" },
                  { key: "contact", label: "Đầu mối liên hệ", required: false },
                ]}
                save={(v) => run("/sponsors", v)}
              />
              <ul>
                {data.sponsors.map((s) => (
                  <li key={s.id}>
                    {s.name} · {s.contact} ·{" "}
                    {s.status === "active" ? "Đang dùng" : "Tạm ngừng"}{" "}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run("/sponsors", {
                          ...s,
                          status: s.status === "active" ? "inactive" : "active",
                        })
                      }
                    >
                      {s.status === "active" ? "Tạm ngừng" : "Kích hoạt"}{" "}
                      {s.name}
                    </button>
                  </li>
                ))}
              </ul>
              <EntityForm
                key={`funding-${formVersion}`}
                title="Ghi nhận tài trợ / chi"
                busy={busy}
                initial={{ kind: "receipt" }}
                save={(v) => run("/funding", v)}
                fields={[
                  {
                    key: "campaignId",
                    label: "Chiến dịch nhận tài trợ",
                    options: optionRows(data.campaigns),
                  },
                  {
                    key: "sponsorId",
                    label: "Nhà tài trợ",
                    required: false,
                    options: optionRows(
                      data.sponsors.filter((s) => s.status === "active"),
                    ),
                  },
                  {
                    key: "kind",
                    label: "Loại chứng từ",
                    options: [
                      ["pledge", "Cam kết"],
                      ["receipt", "Thực nhận"],
                      ["expense", "Khoản chi"],
                    ],
                  },
                  {
                    key: "amountVnd",
                    label: "Số tiền (VND)",
                    type: "number",
                    min: 1,
                    max: 1000000000000,
                    step: 1,
                  },
                  {
                    key: "reference",
                    label: "Mã tham chiếu chứng từ",
                    maxLength: 120,
                  },
                  { key: "note", label: "Nội dung / căn cứ", type: "textarea" },
                ]}
              />
              <label>
                Lý do hủy ghi nhận chứng từ{" "}
                <textarea
                  maxLength={2000}
                  value={voidNote}
                  onChange={(e) => setVoidNote(e.target.value)}
                />
              </label>
              <ul>
                {data.fundingEntries.map((f) => (
                  <li key={f.id}>
                    {time(f.createdAt)} ·{" "}
                    {data.campaigns.find((c) => c.id === f.campaignId)?.title} ·{" "}
                    {
                      {
                        pledge: "Cam kết",
                        receipt: "Thực nhận",
                        expense: "Chi",
                      }[f.kind]
                    }{" "}
                    {money(f.amountVnd)} · {f.sponsorName || "Nội bộ"}
                    <p>
                      {f.reference} · {f.note}
                    </p>
                    {f.voidedAt ? (
                      <p>
                        Đã hủy ghi nhận · {time(f.voidedAt)} · {f.voidNote}
                      </p>
                    ) : (
                      <button
                        type="button"
                        disabled={busy || !voidNote.trim()}
                        onClick={() =>
                          run(`/funding/${f.id}/void`, { note: voidNote })
                        }
                      >
                        Hủy ghi nhận {f.reference}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tab === "community" && (
            <section className="eg-card">
              <h2>Cộng đồng</h2>
              <EntityForm
                key={`group-${formVersion}`}
                title="Tạo nhóm cộng đồng"
                busy={busy}
                fields={[
                  { key: "name", label: "Tên nhóm" },
                  {
                    key: "description",
                    label: "Giới thiệu nhóm",
                    type: "textarea",
                  },
                ]}
                save={(v) => run("/groups", v)}
              />
              <ul>
                {data.groups.map((g) => (
                  <li key={g.id}>
                    {g.name} · {g.memberCount} thành viên ·{" "}
                    {g.status === "active" ? "Đang mở" : "Đã lưu trữ"}{" "}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run("/groups", {
                          ...g,
                          status: g.status === "active" ? "archived" : "active",
                        })
                      }
                    >
                      {g.status === "active" ? "Lưu trữ" : "Mở lại"} {g.name}
                    </button>
                  </li>
                ))}
              </ul>
              <h3>Nội dung cần kiểm duyệt</h3>
              {data.messages.map((m) => (
                <article key={m.id} className="eg-card">
                  <p>
                    {m.authorName} ·{" "}
                    {data.groups.find((g) => g.id === m.groupId)?.name} ·{" "}
                    {time(m.createdAt)}
                  </p>
                  <p>
                    {m.parentId ? "Trao đổi trong bài" : "Bài viết"} ·{" "}
                    {
                      {
                        pending: "Chờ duyệt",
                        published: "Đã duyệt",
                        hidden: "Đã ẩn",
                      }[m.status]
                    }
                  </p>
                  <p style={{ whiteSpace: "pre-wrap" }}>{m.message}</p>
                  <EntityForm
                    key={`${m.id}-${m.status}`}
                    title="Lưu kiểm duyệt"
                    busy={busy}
                    initial={{
                      status: m.status === "published" ? "hidden" : "published",
                      note: m.moderationNote,
                    }}
                    fields={[
                      {
                        key: "status",
                        label: `Kết quả duyệt ${m.id}`,
                        options: [
                          ["published", "Xuất bản"],
                          ["hidden", "Ẩn nội dung"],
                        ],
                      },
                      {
                        key: "note",
                        label: `Ghi chú kiểm duyệt ${m.id}`,
                        type: "textarea",
                      },
                    ]}
                    save={(v) => run(`/messages/${m.id}/moderate`, v)}
                  />
                </article>
              ))}
            </section>
          )}
          {tab === "impact" && (
            <section className="eg-card">
              <h2>Báo cáo tác động</h2>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  void (async () => {
                    setBusy(true);
                    try {
                      const result = await downloadImpactReport();
                      const url = URL.createObjectURL(result.blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "ecoloop-impact.csv";
                      a.click();
                      setTimeout(() => URL.revokeObjectURL(url), 1000);
                    } catch (e) {
                      setMessage(e.message);
                    } finally {
                      setBusy(false);
                    }
                  })()
                }
              >
                Xuất căn cứ tác động CSV
              </button>
              <p>{data.impact.methodology}</p>
              <ul>
                {data.impact.confirmedByUnit.map((q) => (
                  <li key={q.unit}>
                    Đã xác minh {q.quantity} {q.unit} · {q.submissions} lượt
                  </li>
                ))}
              </ul>
              <p>Đối tác thực nhận {data.impact.receivedWeightKg} kg</p>
              <p>
                CO2 ước tính{" "}
                {data.impact.estimatedCo2Kg === null
                  ? "Chưa có hệ số"
                  : `${data.impact.estimatedCo2Kg} kg CO2e`}{" "}
                · Phần chưa có hệ số {data.impact.unestimatedWeightKg} kg vật
                liệu
              </p>
              <EntityForm
                key={`factor-${formVersion}`}
                title="Thêm phiên bản hệ số"
                busy={busy}
                initial={{ effectiveFrom: nowLocal() }}
                save={(v) =>
                  run("/impact-factors", {
                    ...v,
                    effectiveFrom: new Date(v.effectiveFrom).toISOString(),
                  })
                }
                fields={[
                  {
                    key: "wasteTypeId",
                    label: "Vật liệu",
                    options: optionRows(data.wasteTypes),
                  },
                  {
                    key: "kgCo2PerKg",
                    label: "kg CO2e / kg vật liệu",
                    type: "number",
                    min: 0,
                    max: 100000,
                    step: "0.000001",
                  },
                  { key: "sourceUrl", label: "Nguồn tham khảo", type: "url" },
                  {
                    key: "methodology",
                    label: "Phương pháp và phạm vi áp dụng",
                    type: "textarea",
                  },
                  {
                    key: "effectiveFrom",
                    label: "Có hiệu lực từ",
                    type: "datetime-local",
                  },
                ]}
              />
              <ul>
                {data.impactFactors.map((f) => (
                  <li key={f.id}>
                    {f.wasteTypeName} · {f.kgCo2PerKg} kg CO2e/kg ·{" "}
                    {time(f.effectiveFrom)}
                    <p>
                      {f.methodology} ·{" "}
                      <a href={f.sourceUrl} target="_blank" rel="noreferrer">
                        Nguồn hệ số
                      </a>{" "}
                      · Phiên bản {f.id}
                    </p>
                  </li>
                ))}
              </ul>
              <h3>Căn cứ khối lượng thực nhận</h3>
              <ul>
                {data.impact.receipts.map((r) => (
                  <li key={r.id}>
                    {r.wasteTypeName} · {r.receivedWeightKg} kg ·{" "}
                    {time(r.receivedAt)} ·{" "}
                    {r.factorId ? `Hệ số ${r.factorId}` : "Chưa có hệ số"}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tab === "iot" && (
            <section className="eg-card">
              <h2>Thiết bị IoT</h2>
              <p>
                Số đo cập nhật độ đầy và cảnh báo vận hành. Điểm vẫn cần giao
                dịch được xác minh.
              </p>
              <EntityForm
                key={`device-${formVersion}`}
                title="Đăng ký thiết bị"
                busy={busy}
                save={(v) => run("/devices", v)}
                fields={[
                  { key: "name", label: "Tên thiết bị" },
                  {
                    key: "binId",
                    label: "Trạm gắn thiết bị",
                    options: optionRows(data.bins),
                  },
                ]}
              />
              {secret && (
                <div role="status">
                  <strong>Khóa mới · {secret.name}</strong>
                  <p>
                    Lưu vào thiết bị. Khóa chỉ hiển thị trong phiên thao tác
                    này.
                  </p>
                  <code style={{ overflowWrap: "anywhere" }}>{secret.key}</code>
                  <button type="button" onClick={() => setSecret(null)}>
                    Ẩn khóa
                  </button>
                </div>
              )}
              <ul>
                {data.devices.map((d) => (
                  <li key={d.id}>
                    <strong>{d.name}</strong> ·{" "}
                    {data.bins.find((b) => b.id === d.binId)?.name} ·{" "}
                    {d.status === "active" ? "Đang dùng" : "Đã thu hồi"}
                    <p>
                      Lần nhận gần nhất {time(d.lastSeenAt)} · Lần đo{" "}
                      {time(d.lastRecordedAt)} · Sequence {d.lastSequence} ·
                      Khóa v{d.keyVersion}
                    </p>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(`/devices/${d.id}/rotate-key`)}
                    >
                      Xoay khóa {d.name}
                    </button>
                    <button
                      type="button"
                      disabled={busy || d.status === "revoked"}
                      onClick={() => run(`/devices/${d.id}/revoke`)}
                    >
                      Thu hồi {d.name}
                    </button>
                  </li>
                ))}
              </ul>
              <h3>Số đo gần nhất</h3>
              <ul>
                {data.readings.map((r) => (
                  <li key={r.id}>
                    {r.deviceName} · Đầy {r.fullness}% · Pin {r.battery ?? "—"}%
                    · Khối lượng {r.weightKg ?? "—"} kg · {time(r.recordedAt)} ·{" "}
                    {r.applied ? "Đã áp dụng" : "Chỉ lưu lịch sử"}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
