import { useEffect, useState } from "react";
import { requestBackend } from "../services/supabaseStore";
import "./LifecyclePage.css";

const labels = {
  active: "Đang hiệu lực",
  scheduled: "Chưa đến hạn",
  expired: "Hết hạn",
  revoked: "Thu hồi",
  pending: "Chờ duyệt / nhận",
  approved: "Đã duyệt",
  rejected: "Từ chối",
  fulfilled: "Đã bàn giao",
  partially_returned: "Trả một phần",
  returned: "Đã trả",
  requested: "Chờ tiếp nhận",
  received: "Đã kiểm nhận",
  suspended: "Đình chỉ",
  issued: "Đã cấp",
  open: "Đang mở",
  closed: "Đã chốt",
  paused: "Tạm dừng",
  recalled: "Đã thu hồi",
  waived: "Miễn thu hồi",
  failed: "Cần xử lý",
  success: "Thành công",
  published: "Đã công bố",
  retired: "Ngừng cấp",
};
const date = (value) =>
  value ? new Date(value).toLocaleString("vi-VN") : "Không giới hạn (kế thừa)";
const options = (rows, label = "title") =>
  rows.map((r) => [r.id, r[label] || r.name || r.id]);
const field = (key, label, type = "text", extra = {}) => ({
  key,
  label,
  type,
  ...extra,
});
const reasonField = field("reason", "Lý do / căn cứ quyết định");
const periodFields = [
  field("startsAt", "Bắt đầu", "datetime-local"),
  field("endsAt", "Kết thúc", "datetime-local"),
];

export function Form({ title, fields, submit, busy, run, requestKey = false }) {
  const [values, setValues] = useState({});
  const freshKey = () =>
    window.crypto?.randomUUID?.() ||
    `request-${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const [key, setKey] = useState(freshKey);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const body = {};
        for (const f of fields) {
          const value = values[f.key] ?? f.default ?? "";
          if (!value && f.optional) continue;
          body[f.key] =
            f.type === "number"
              ? Number(value)
              : f.type === "datetime-local"
                ? new Date(value).toISOString()
                : f.type === "boolean"
                  ? value === "true"
                  : value;
        }
        if (requestKey) body.clientRequestId = key;
        Promise.resolve(run(() => submit(body))).then((ok) => {
          if (ok && requestKey) setKey(freshKey());
        });
      }}
    >
      <fieldset disabled={busy}>
        <legend>{title}</legend>
        {fields.map((f) => (
          <label key={f.key}>
            {f.label}
            {f.options || f.type === "boolean" ? (
              <select
                required={!f.optional}
                value={values[f.key] ?? f.default ?? ""}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.key]: e.target.value }))
                }
              >
                <option value="">Chọn…</option>
                {(f.type === "boolean"
                  ? [
                      ["true", "Có"],
                      ["false", "Không"],
                    ]
                  : f.options
                ).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
            ) : (
              <input
                required={!f.optional}
                type={f.type}
                min={f.type === "number" ? (f.min ?? 1) : undefined}
                step={f.type === "number" ? 1 : undefined}
                maxLength={2000}
                value={values[f.key] ?? f.default ?? ""}
                onChange={(e) =>
                  setValues((v) => ({ ...v, [f.key]: e.target.value }))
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

function ReturnReceipt({ row, busy, run, post }) {
  const [note, setNote] = useState("");
  const [lines, setLines] = useState({});
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        run(() =>
          post(`/benefits/returns/${row.id}/receive`, {
            reason: note,
            lines: row.lines.map((l) => ({
              id: l.id,
              receivedQuantity: Number(lines[l.id]?.quantity ?? l.quantity),
              condition: lines[l.id]?.condition || "damaged",
            })),
          }),
        );
      }}
    >
      <fieldset disabled={busy}>
        <legend>Tiếp nhận và kiểm tra hàng trả</legend>
        {row.lines.map((l) => (
          <div className="eg-lifecycle-receipt" key={l.id}>
            <span>
              {l.rewardTitle} · yêu cầu {l.quantity}
            </span>
            <label>
              Số thực nhận
              <input
                type="number"
                required
                min="0"
                max={l.quantity}
                step="1"
                value={lines[l.id]?.quantity ?? l.quantity}
                onChange={(e) =>
                  setLines((v) => ({
                    ...v,
                    [l.id]: { ...v[l.id], quantity: e.target.value },
                  }))
                }
              />
            </label>
            <label>
              Kết quả kiểm tra
              <select
                value={lines[l.id]?.condition || "damaged"}
                onChange={(e) =>
                  setLines((v) => ({
                    ...v,
                    [l.id]: { ...v[l.id], condition: e.target.value },
                  }))
                }
              >
                <option value="damaged">Hỏng / cách ly</option>
                <option value="restockable">
                  Hàng vật lý đủ điều kiện nhập kho
                </option>
                <option value="external_unused">
                  Voucher / dịch vụ chưa dùng, có xác nhận
                </option>
                <option value="external_consumed">
                  Voucher / dịch vụ đã dùng
                </option>
              </select>
            </label>
          </div>
        ))}
        <label>
          Bằng chứng kiểm nhận
          <textarea
            required
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button>Ghi nhận thực nhận</button>
      </fieldset>
    </form>
  );
}

export default function LifecyclePage() {
  const [data, setData] = useState(null);
  const [params] = useState(
    () => new URLSearchParams(window.location.hash.split("?")[1] || ""),
  );
  const [tab, setTab] = useState(() =>
    ["permissions", "rewards", "returns", "recognition", "linked"].includes(
      params.get("section"),
    )
      ? params.get("section")
      : "permissions",
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [reason, setReason] = useState("");
  const [selectedUsers, setSelectedUsers] = useState([]);
  async function load() {
    const [permissions, benefits, recognition, users, bins] = await Promise.all(
      ["/permissions", "/benefits", "/recognition", "/users", "/bins"].map(
        (p) => requestBackend("/api/admin" + p),
      ),
    );
    setData({
      permissions: permissions.data,
      ...benefits.data,
      ...recognition.data,
      users: users.data,
      bins: bins.data,
    });
  }
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, []);
  async function run(work) {
    if (busy) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      await load();
      setMessage("Đã lưu và tải lại dữ liệu mới nhất.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (data && params.get("focus"))
      document
        .getElementById(`source-${params.get("focus")}`)
        ?.scrollIntoView?.({ block: "center" });
  }, [data, params]);
  const post = (path, body = {}) =>
    requestBackend("/api/admin" + path, { method: "POST", body });
  const action = (path, body = {}) => {
    if (!reason.trim()) {
      setError("Nhập lý do quyết định trước khi thao tác.");
      return;
    }
    run(() => post(path, { reason, ...body }));
  };
  const form = (title, path, fields, transform = (v) => v) => (
    <Form
      key={path + title}
      title={title}
      fields={fields}
      busy={busy}
      run={run}
      submit={(v) =>
        path === "/benefits/inventory-kind"
          ? post(`/benefits/inventory/${v.rewardId}/kind`, {
              kind: v.kind,
              reason: v.reason,
            })
          : post(path, transform(v))
      }
    />
  );
  return (
    <div className="eg-page eg-lifecycle">
      <h1>Tài khoản · Danh hiệu · Quyền lợi</h1>
      <p>
        Quyền nghiệp vụ có phạm vi và thời hạn. Danh hiệu xét từ bằng chứng.
        Điểm thành tích được giữ riêng với số dư đổi quà.
      </p>
      {error && (
        <p role="alert" className="eg-lifecycle-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <nav aria-label="Nhóm quản trị">
        {[
          ["permissions", "Quyền nghiệp vụ"],
          ["rewards", "Cấp thưởng"],
          ["returns", "Hoàn trả"],
          ["recognition", "Danh hiệu / Kỳ xét"],
          ["linked", "Liên thông / Hàng loạt"],
        ].map(([id, title]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {title}
          </button>
        ))}
      </nav>
      <label>
        Lý do cho quyết định trên sổ
        <textarea
          maxLength={2000}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ghi rõ căn cứ cấp, thu hồi hoặc đối soát"
        />
      </label>
      <button disabled={busy} onClick={() => run(load)}>
        Tải lại
      </button>
      {!data ? (
        <p role="status">Đang tải sổ quản trị…</p>
      ) : (
        <>
          {tab === "permissions" && (
            <>
              {form("Cấp quyền có thời hạn", "/permissions", [
                field("userId", "Người nhận quyền", "text", {
                  options: options(data.users, "name"),
                }),
                field("permission", "Nghiệp vụ", "text", {
                  options: [
                    ["contribution.verify", "Xác minh đóng góp"],
                    ["reward.fulfill", "Bàn giao / nhận trả quà"],
                  ],
                }),
                field("binId", "Điểm áp dụng", "text", {
                  options: options(data.bins, "name"),
                }),
                ...periodFields,
                reasonField,
              ])}
              <h2>Sổ quyền đã cấp</h2>
              {data.permissions.map((g) => (
                <article id={`source-${g.id}`} key={g.id}>
                  <h3>
                    {g.userName} ·{" "}
                    {g.permission === "reward.fulfill"
                      ? "Phát quà"
                      : "Xác minh"}
                  </h3>
                  <p>
                    {g.binName || "Toàn hệ thống — quyền kế thừa cần rà soát"} ·{" "}
                    {labels[g.effectiveStatus]}
                    <br />
                    {date(g.startsAt)} → {date(g.endsAt)} · {g.reason}
                  </p>
                  {g.status === "active" && (
                    <button
                      disabled={busy}
                      onClick={() => action(`/permissions/${g.id}/revoke`)}
                    >
                      Thu hồi quyền và phiên đăng nhập
                    </button>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "rewards" && (
            <>
              {form("Tạo chương trình thưởng", "/benefits/programs", [
                field("title", "Tên chương trình"),
                field("rewardId", "Quà", "text", {
                  options: options(data.inventory),
                }),
                field("quantity", "Số lượng mỗi suất", "number", {
                  default: 1,
                }),
                field("pickupBinId", "Nơi nhận", "text", {
                  options: options(data.bins, "name"),
                }),
                ...periodFields,
                field("maxPerUser", "Số suất tối đa mỗi người", "number", {
                  default: 1,
                }),
                field("maxGrants", "Tổng suất tối đa", "number"),
                field(
                  "requiresSecondApproval",
                  "Cần người duyệt độc lập",
                  "boolean",
                  { default: "true" },
                ),
              ])}
              <h2>Chương trình và hạn mức</h2>
              {data.programs.map((p) => (
                <article id={`source-${p.id}`} key={p.id}>
                  <h3>{p.title}</h3>
                  <p>
                    {labels[p.status]} · {p.quantity} quà/suất · {p.maxPerUser}{" "}
                    suất/người · trần {p.maxGrants} suất ·{" "}
                    {p.requiresSecondApproval
                      ? "Duyệt độc lập"
                      : "Quản trị được duyệt trực tiếp"}
                  </p>
                  <p>
                    {date(p.startsAt)} → {date(p.endsAt)}
                  </p>
                  {!["recalled", "closed"].includes(p.status) &&
                    [
                      [
                        p.status === "active" ? "paused" : "active",
                        p.status === "active" ? "Tạm dừng cấp" : "Mở lại",
                      ],
                      ["recalled", "Thu hồi chương trình"],
                      ["closed", "Đóng chương trình"],
                    ].map(([status, title]) => (
                      <button
                        key={status}
                        disabled={busy}
                        onClick={() =>
                          action(`/benefits/programs/${p.id}/status`, {
                            status,
                          })
                        }
                      >
                        {title}
                      </button>
                    ))}
                </article>
              ))}
              {form("Đề nghị cấp thưởng", "/benefits/requests", [
                field("programId", "Chương trình", "text", {
                  options: options(data.programs),
                }),
                field("userId", "Người nhận", "text", {
                  options: options(data.users, "name"),
                }),
                field("reference", "Mã đề nghị duy nhất"),
                reasonField,
              ])}
              <h2>Sổ duyệt cấp</h2>
              {data.requests.map((r) => (
                <article id={`source-${r.id}`} key={r.id}>
                  <p>
                    {data.users.find((u) => u.id === r.userId)?.name} ·{" "}
                    {data.programs.find((p) => p.id === r.programId)?.title} ·{" "}
                    {labels[r.status]}
                  </p>
                  <p>
                    {r.note} · {r.reviewNote}
                  </p>
                  {r.status === "pending" && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(`/benefits/requests/${r.id}/approve`)
                        }
                      >
                        Duyệt cấp
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(`/benefits/requests/${r.id}/reject`)
                        }
                      >
                        Từ chối
                      </button>
                    </>
                  )}
                </article>
              ))}
              <h2>Quyền nhận quà</h2>
              {data.grants.map((g) => (
                <article id={`source-${g.id}`} key={g.id}>
                  <h3>
                    {g.userName} · {labels[g.status] || g.status}
                  </h3>
                  <p>
                    {g.items
                      .map((i) => `${i.rewardTitle} × ${i.quantity}`)
                      .join(", ")}{" "}
                    · {g.totalCostPoints} điểm · hạn {date(g.expiresAt)}
                  </p>
                  <p>
                    {g.sourceKind === "points_redemption"
                      ? "Đổi bằng điểm"
                      : "Quà được cấp"}{" "}
                    · {g.grantNote}
                  </p>
                  {[
                    "pending",
                    "suspended",
                    "fulfilled",
                    "partially_returned",
                  ].includes(g.status) && (
                    <button
                      disabled={busy}
                      onClick={() => action(`/benefits/grants/${g.id}/revoke`)}
                    >
                      {["fulfilled", "partially_returned"].includes(g.status)
                        ? "Mở đối soát quà đã phát"
                        : "Thu hồi quyền nhận"}
                    </button>
                  )}
                </article>
              ))}
              {form("Phân loại cách bàn giao quà", "/benefits/inventory-kind", [
                field("rewardId", "Quà cần phân loại", "text", {
                  options: options(data.inventory),
                }),
                field("kind", "Loại bàn giao", "text", {
                  options: [
                    ["physical", "Hàng vật lý"],
                    ["voucher", "Voucher"],
                    ["service", "Dịch vụ"],
                  ],
                }),
                reasonField,
              ])}
              <h2>Tồn khả dụng</h2>
              <table>
                <thead>
                  <tr>
                    <th>Quà</th>
                    <th>Tồn thực</th>
                    <th>Đang giữ</th>
                    <th>Có thể cấp</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inventory.map((r) => (
                    <tr key={r.id}>
                      <td>{r.title}</td>
                      <td>{r.stock ?? "Không giới hạn"}</td>
                      <td>{r.reserved}</td>
                      <td>{r.available ?? "Không giới hạn"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {tab === "returns" && (
            <>
              <p>
                Kiểm nhận hàng trước khi duyệt hoàn điểm. Hàng hỏng được cách
                ly; nhập lại tồn là quyết định riêng sau kiểm tra.
              </p>
              <Form
                title="Lập yêu cầu trả từng phần"
                busy={busy}
                run={run}
                fields={[
                  field("itemId", "Dòng quà đã nhận", "text", {
                    options: data.grants
                      .filter((g) =>
                        ["fulfilled", "partially_returned"].includes(g.status),
                      )
                      .flatMap((g) =>
                        g.items.map((i) => [
                          i.id,
                          `${g.userName} · ${i.rewardTitle} × ${i.quantity}`,
                        ]),
                      ),
                  }),
                  field("quantity", "Số lượng trả", "number", { default: 1 }),
                  reasonField,
                ]}
                submit={(v) => {
                  const batch = data.grants.find((g) =>
                    g.items.some((i) => i.id === v.itemId),
                  );
                  return post(`/benefits/grants/${batch.id}/returns`, {
                    reason: v.reason,
                    lines: [{ itemId: v.itemId, quantity: v.quantity }],
                  });
                }}
              />
              {data.returns.map((r) => (
                <article id={`source-${r.id}`} key={r.id}>
                  <h3>Hồ sơ trả · {labels[r.status]}</h3>
                  <p>
                    {r.reason} · Hoàn {r.refundedPoints} điểm
                  </p>
                  {r.lines.map((l) => (
                    <p key={l.id}>
                      {l.rewardTitle} · yêu cầu {l.quantity} · nhận{" "}
                      {l.receivedQuantity} ·{" "}
                      {{
                        damaged: "Hỏng",
                        restockable: "Có thể nhập kho",
                        external_unused: "Chưa sử dụng",
                        external_consumed: "Đã sử dụng",
                      }[l.condition] || "Chưa kiểm tra"}
                      {r.status === "approved" &&
                        l.condition === "restockable" &&
                        !l.restockedAt && (
                          <button
                            disabled={busy}
                            onClick={() =>
                              action(`/benefits/return-lines/${l.id}/restock`)
                            }
                          >
                            Nhập tồn đã kiểm nhận
                          </button>
                        )}
                    </p>
                  ))}
                  {r.status === "requested" && (
                    <ReturnReceipt row={r} busy={busy} run={run} post={post} />
                  )}
                  {["requested", "received"].includes(r.status) && (
                    <>
                      <button
                        disabled={busy || r.status !== "received"}
                        onClick={() =>
                          action(`/benefits/returns/${r.id}/resolve`, {
                            status: "approved",
                          })
                        }
                      >
                        Duyệt hoàn theo thực nhận
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(`/benefits/returns/${r.id}/resolve`, {
                            status: "rejected",
                          })
                        }
                      >
                        Từ chối hoàn
                      </button>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "recognition" && (
            <>
              {form("Công bố phiên bản danh hiệu", "/recognition/definitions", [
                field("code", "Mã danh hiệu (chữ thường, số, gạch nối)"),
                field("title", "Tên danh hiệu"),
                field("metric", "Tiêu chí", "text", {
                  options: [
                    ["points", "Điểm thành tích đã xác minh"],
                    ["submissions", "Số đóng góp xác minh"],
                    ["shifts", "Số ca hoàn tất"],
                  ],
                }),
                field("threshold", "Ngưỡng đạt", "number"),
                field("validDays", "Số ngày hiệu lực", "number", {
                  default: 365,
                }),
              ])}
              {data.definitions.map((d) => (
                <article key={d.id}>
                  <h3>
                    {d.title} · phiên bản {d.version}
                  </h3>
                  <p>
                    {d.code} · ngưỡng {d.threshold} · {labels[d.status]}
                  </p>
                  {d.status === "published" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        action(`/recognition/definitions/${d.id}/retire`)
                      }
                    >
                      Ngừng cấp phiên bản
                    </button>
                  )}
                </article>
              ))}
              {form("Tạo kỳ xét", "/recognition/periods", [
                field("title", "Tên kỳ"),
                ...periodFields,
              ])}
              {data.periods.map((p) => (
                <article id={`source-${p.id}`} key={p.id}>
                  <h3>
                    {p.title} · {labels[p.status]}
                  </h3>
                  <p>
                    {date(p.startsAt)} → {date(p.endsAt)}
                  </p>
                  {p.status === "open" && (
                    <button
                      disabled={busy}
                      onClick={() =>
                        action(`/recognition/periods/${p.id}/close`)
                      }
                    >
                      Chốt bằng chứng và xếp hạng
                    </button>
                  )}
                  {p.status === "closed" && (
                    <table>
                      <thead>
                        <tr>
                          <th>Người tham gia</th>
                          <th>Hạng</th>
                          <th>Thành tích</th>
                          <th>Đóng góp</th>
                          <th>Ca</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.scores
                          .filter((s) => s.periodId === p.id)
                          .map((s) => (
                            <tr key={s.userId}>
                              <td>
                                {
                                  data.users.find((u) => u.id === s.userId)
                                    ?.name
                                }
                              </td>
                              <td>{s.rank}</td>
                              <td>{s.points}</td>
                              <td>{s.submissions}</td>
                              <td>{s.shifts}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  )}
                </article>
              ))}
              {form("Cấp / cấp lại danh hiệu", "/recognition/awards", [
                field("userId", "Người nhận", "text", {
                  options: options(data.users, "name"),
                }),
                field("definitionId", "Phiên bản tiêu chí", "text", {
                  options: data.definitions.map((d) => [
                    d.id,
                    `${d.title} v${d.version}`,
                  ]),
                }),
                field("periodId", "Kỳ đã chốt", "text", {
                  options: options(
                    data.periods.filter((p) => p.status === "closed"),
                  ),
                }),
                field("reference", "Mã cấp duy nhất"),
                field("supersedes", "Danh hiệu cũ khi cấp lại", "text", {
                  optional: true,
                  options: data.awards
                    .filter((a) =>
                      ["revoked", "expired"].includes(a.effectiveStatus),
                    )
                    .map((a) => [
                      a.id,
                      `${a.userName} · ${a.criteriaSnapshot.title}`,
                    ]),
                }),
                reasonField,
              ])}
              {data.awards.map((a) => (
                <article id={`source-${a.id}`} key={a.id}>
                  <h3>
                    {a.userName} · {a.criteriaSnapshot.title} ·{" "}
                    {labels[a.effectiveStatus]}
                  </h3>
                  <p>
                    {a.score} thành tích theo tiêu chí v
                    {a.criteriaSnapshot.version} · hạn {date(a.expiresAt)}
                  </p>
                  <p>
                    {a.evidence.pointEvidence.length} bằng chứng điểm ·{" "}
                    {a.evidence.dutyShifts.length} ca · {a.reason}
                  </p>
                  <details>
                    <summary>Xem nguồn bằng chứng</summary>
                    {a.evidence.pointEvidence.map((id) => {
                      const evidence = (data.evidence || []).find(
                        (e) => e.id === id,
                      );
                      return (
                        <p key={id}>
                          #{id} ·{" "}
                          {evidence
                            ? `${evidence.sourceKind === "qr_submission" ? "Đóng góp tái chế" : "Nhiệm vụ"} ${evidence.sourceId} · ${evidence.points} điểm · ${date(evidence.occurredAt)} · ${evidence.status === "void" ? "Đã vô hiệu" : "Hợp lệ"}`
                            : "Xem sổ nguồn để đối chiếu"}
                          {evidence?.status === "valid" && (
                            <button
                              disabled={busy}
                              onClick={() =>
                                action(`/recognition/evidence/${id}/void`)
                              }
                            >
                              Vô hiệu bằng chứng và rà soát quyền lợi
                            </button>
                          )}
                        </p>
                      );
                    })}
                    {a.evidence.dutyShifts.map((id) => (
                      <p key={id}>Ca trực đã hoàn tất: {id}</p>
                    ))}
                  </details>

                  {["issued", "suspended"].includes(a.effectiveStatus) && (
                    <>
                      {a.effectiveStatus === "suspended" ? (
                        <button
                          disabled={busy}
                          onClick={() =>
                            action(`/recognition/awards/${a.id}/status`, {
                              status: "issued",
                            })
                          }
                        >
                          Khôi phục hiệu lực
                        </button>
                      ) : (
                        <button
                          disabled={busy}
                          onClick={() =>
                            action(`/recognition/awards/${a.id}/status`, {
                              status: "suspended",
                            })
                          }
                        >
                          Đình chỉ
                        </button>
                      )}
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(`/recognition/awards/${a.id}/status`, {
                            status: "revoked",
                          })
                        }
                      >
                        Thu hồi và xử lý quyền lợi
                      </button>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
          {tab === "linked" && (
            <>
              {form("Gắn quyền lợi cho phiên bản", "/recognition/benefits", [
                field("definitionId", "Phiên bản danh hiệu", "text", {
                  options: data.definitions.map((d) => [
                    d.id,
                    `${d.title} v${d.version}`,
                  ]),
                }),
                field("programId", "Chương trình quyền lợi", "text", {
                  options: options(data.programs),
                }),
              ])}
              {data.awards
                .filter((a) => a.effectiveStatus === "issued")
                .map((a) => (
                  <article id={`source-${a.id}`} key={a.id}>
                    <h3>
                      {a.userName} · {a.criteriaSnapshot.title}
                    </h3>
                    {data.benefits
                      .filter((b) => b.definitionId === a.definitionId)
                      .map((b) => (
                        <button
                          disabled={busy}
                          key={b.id}
                          onClick={() =>
                            action(`/recognition/awards/${a.id}/benefits`, {
                              benefitId: b.id,
                            })
                          }
                        >
                          Đề nghị quyền lợi{" "}
                          {
                            data.programs.find((p) => p.id === b.programId)
                              ?.title
                          }
                        </button>
                      ))}
                  </article>
                ))}
              <h2>Danh sách cấp hàng loạt (tối đa 200 người)</h2>
              <label>
                Người nhận
                <select
                  multiple
                  size="7"
                  value={selectedUsers}
                  onChange={(e) =>
                    setSelectedUsers(
                      Array.from(e.target.selectedOptions, (o) => o.value),
                    )
                  }
                >
                  {data.users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
              {form(
                "Tạo đợt cấp danh hiệu",
                "/recognition/bulk",
                [
                  field("reference", "Mã đợt duy nhất"),
                  field("definitionId", "Danh hiệu", "text", {
                    options: data.definitions.map((d) => [
                      d.id,
                      `${d.title} v${d.version}`,
                    ]),
                  }),
                  field("periodId", "Kỳ đã chốt", "text", {
                    options: options(
                      data.periods.filter((p) => p.status === "closed"),
                    ),
                  }),
                  reasonField,
                ],
                (v) => ({ ...v, kind: "recognition", userIds: selectedUsers }),
              )}
              {form(
                "Tạo đợt đề nghị thưởng",
                "/recognition/bulk",
                [
                  field("reference", "Mã đợt duy nhất"),
                  field("programId", "Chương trình", "text", {
                    options: options(data.programs),
                  }),
                  reasonField,
                ],
                (v) => ({ ...v, kind: "reward", userIds: selectedUsers }),
              )}
              {data.jobs.map((j) => (
                <article key={j.id}>
                  <h3>{j.reference}</h3>
                  <button
                    disabled={busy}
                    onClick={() =>
                      run(() => post(`/recognition/bulk/${j.id}/run`))
                    }
                  >
                    Chạy / thử lại các dòng lỗi
                  </button>
                  {j.results.map((r) => (
                    <p key={r.userId}>
                      {data.users.find((u) => u.id === r.userId)?.name} ·{" "}
                      {labels[r.status]} · {r.result} · {r.attempts} lần
                    </p>
                  ))}
                </article>
              ))}
              <h2>Đối soát quà đã sử dụng</h2>
              {data.reconciliations.map((r) => (
                <article id={`source-${r.id}`} key={r.id}>
                  <p>
                    {data.users.find((u) => u.id === r.userId)?.name} ·{" "}
                    {labels[r.status]} · {r.reason}
                  </p>
                  <p>{r.resolution}</p>
                  {r.status === "open" && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(
                            `/recognition/reconciliations/${r.id}/resolve`,
                            { status: "returned" },
                          )
                        }
                      >
                        Chốt sau khi nhận trả đầy đủ
                      </button>
                      <button
                        disabled={busy}
                        onClick={() =>
                          action(
                            `/recognition/reconciliations/${r.id}/resolve`,
                            { status: "waived" },
                          )
                        }
                      >
                        Duyệt miễn thu hồi
                      </button>
                    </>
                  )}
                </article>
              ))}
            </>
          )}
        </>
      )}
    </div>
  );
}
