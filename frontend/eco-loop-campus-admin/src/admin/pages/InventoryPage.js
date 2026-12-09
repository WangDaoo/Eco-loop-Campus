import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { requestBackend } from "../services/supabaseStore";
import { Form } from "./LifecyclePage";
import "./LifecyclePage.css";

const f = (key, label, type = "text", extra = {}) => ({
  key,
  label,
  type,
  ...extra,
});
const opts = (rows, label = "name") =>
  rows.map((r) => [r.id, r[label] || r.id]);
const reason = f("reason", "Lý do / bằng chứng");
const names = {
  submitted: "Chờ duyệt",
  approved: "Đã duyệt",
  dispatched: "Đang vận chuyển",
  partially_received: "Nhận một phần",
  received: "Đã nhận đủ",
  closed: "Đã chốt",
  cancelled: "Đã hủy",
  counting: "Đang kiểm kê",
  interrupted: "Quá hạn kiểm kê",
  active: "Hoạt động",
  paused: "Tạm dừng",
};

function TransferReceipt({ t, run, post, busy }) {
  const [counts, setCounts] = useState({});
  const [note, setNote] = useState("");
  const [key, setKey] = useState(
    () => `receipt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  );
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const lines = t.lines
          .map((l) => ({
            id: l.id,
            good: Number(counts[l.id]?.good || 0),
            damaged: Number(counts[l.id]?.damaged || 0),
          }))
          .filter((l) => l.good + l.damaged > 0);
        const ok = await run(() =>
          post(`/transfers/${t.id}/receive`, {
            lines,
            reason: note,
            clientRequestId: key,
          }),
        );
        if (ok) {
          setKey(
            `receipt-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          );
          setCounts({});
        }
      }}
    >
      <fieldset disabled={busy}>
        <legend>Nhận hàng tại đích</legend>
        {t.lines.map((l) => (
          <div key={l.id}>
            <p>
              {l.title} · đã nhận {l.receivedGood + l.receivedDamaged}/
              {l.quantity}
            </p>
            <label>
              Số tốt · {l.title}
              <input
                type="number"
                min="0"
                step="1"
                value={counts[l.id]?.good || ""}
                onChange={(e) =>
                  setCounts((v) => ({
                    ...v,
                    [l.id]: { ...v[l.id], good: e.target.value },
                  }))
                }
              />
            </label>
            <label>
              Số hỏng · {l.title}
              <input
                type="number"
                min="0"
                step="1"
                value={counts[l.id]?.damaged || ""}
                onChange={(e) =>
                  setCounts((v) => ({
                    ...v,
                    [l.id]: { ...v[l.id], damaged: e.target.value },
                  }))
                }
              />
            </label>
          </div>
        ))}
        <label>
          Bằng chứng nhận hàng
          <textarea
            required
            maxLength={2000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
        <button type="submit">Ghi thực nhận từng phần</button>
      </fieldset>
    </form>
  );
}

export default function InventoryPage() {
  const [params] = useSearchParams();
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [history, setHistory] = useState([]);
  const [historyLocation, setHistoryLocation] = useState("");
  const [cursor, setCursor] = useState(null);
  const post = (p, body) =>
    requestBackend("/api/admin/inventory" + p, { method: "POST", body });
  const load = useCallback(async () => {
    const [inv, report, users, bins, rewards, permissions, benefits] =
      await Promise.all(
        [
          "/inventory",
          "/inventory/preflight",
          "/users",
          "/bins",
          "/rewards",
          "/permissions",
          "/benefits",
        ].map((p) => requestBackend("/api/admin" + p)),
      );
    const value = {
      ...inv.data,
      report: report.data,
      users: users.data,
      bins: bins.data,
      rewards: rewards.data,
      permissions: permissions.data,
      grants: benefits.data.grants,
    };
    if (params.get("transfer")) {
      const selected = (
        await requestBackend(
          "/api/admin/inventory/transfers/" +
            encodeURIComponent(params.get("transfer")),
        )
      ).data;
      value.transfers = [
        selected,
        ...value.transfers.filter((t) => t.id !== selected.id),
      ];
    }
    if (params.get("count")) {
      const selected = (
        await requestBackend(
          "/api/admin/inventory/counts/" +
            encodeURIComponent(params.get("count")),
        )
      ).data;
      value.counts = [
        selected,
        ...value.counts.filter((c) => c.id !== selected.id),
      ];
    }
    setData(value);
  }, [params]);
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [load]);
  async function run(work) {
    if (busy) return false;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await work();
      await load();
      setMessage("Đã ghi nhận và đối chiếu lại dữ liệu.");
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const form = (title, path, fields, transform = (v) => v, key = false) => (
    <Form
      key={title}
      title={title}
      fields={fields}
      busy={busy}
      run={run}
      requestKey={key}
      submit={(v) => post(path, transform(v))}
    />
  );
  const action = (path, extra = {}) => {
    if (!note.trim()) {
      setError("Nhập lý do quyết định trước khi thao tác.");
      return;
    }
    run(() =>
      post(path, {
        reason: note,
        clientRequestId: `action-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        ...extra,
      }),
    );
  };
  async function ledger(location, append = false) {
    try {
      const response = await requestBackend(
        `/api/admin/inventory/locations/${location}/movements${append && cursor ? `?before=${cursor}` : ""}`,
      );
      setHistory((v) => (append ? [...v, ...response.data] : response.data));
      setHistoryLocation(location);
      setCursor(response.nextCursor);
    } catch (e) {
      setError(e.message);
    }
  }
  if (!data)
    return (
      <div className="eg-page">
        <h1>Kho theo địa điểm</h1>
        <p role={error ? "alert" : "status"}>
          {error || "Đang tải kho và chứng từ…"}
        </p>
      </div>
    );
  const locations = opts(data.locations);
  const rewards = opts(data.rewards, "title");
  const locName = (id) => data.locations.find((l) => l.id === id)?.name || id;
  return (
    <div className="eg-page eg-lifecycle">
      <h1>Kho theo địa điểm</h1>
      <p>
        Trạng thái:{" "}
        {data.active
          ? "Đang giữ và phát theo kho"
          : data.mode === "counting"
            ? "Đang chuyển đổi — giao dịch quà tạm dừng"
            : "Chuẩn bị chuyển đổi"}
        . Số đầu kỳ cần được người vận hành đối chiếu với hàng thực tế.
      </p>
      {error && (
        <p role="alert" className="eg-lifecycle-error">
          {error}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      <button disabled={busy} onClick={() => run(async () => undefined)}>
        Tải lại kho
      </button>
      <label>
        Lý do cho quyết định trên chứng từ
        <textarea
          value={note}
          maxLength={2000}
          onChange={(e) => setNote(e.target.value)}
        />
      </label>
      <details>
        <summary>Địa điểm và quyền kho</summary>
        {form("Tạo kho / điểm phát", "/locations", [
          f("code", "Mã địa điểm"),
          f("name", "Tên địa điểm"),
          f("kind", "Loại địa điểm", "text", {
            options: [
              ["warehouse", "Kho nội bộ"],
              ["pickup", "Điểm phát quà"],
            ],
          }),
          f("address", "Địa chỉ", "text", { optional: true }),
          f("binId", "Ánh xạ điểm nhận cũ", "text", {
            optional: true,
            options: opts(data.bins.filter((b) => !b.inventoryLocationId)),
          }),
        ])}
        {form("Gắn điểm nhận với kho đã tạo", "/bind", [
          f("locationId", "Kho phục vụ điểm nhận", "text", {
            options: opts(data.locations.filter((l) => l.kind === "pickup")),
          }),
          f("binId", "Điểm nhận chưa ánh xạ", "text", {
            options: opts(data.bins.filter((b) => !b.inventoryLocationId)),
          }),
        ])}
        {data.locations.map((l) => (
          <article key={l.id}>
            <strong>
              {l.name} · {names[l.status] || l.status}
            </strong>
            <p>{l.address}</p>
            <button
              disabled={busy}
              onClick={() =>
                action(`/locations/${l.id}/status`, {
                  status: l.status === "active" ? "paused" : "active",
                })
              }
            >
              {l.status === "active" ? "Tạm dừng ghi tại điểm" : "Mở hoạt động"}
            </button>
          </article>
        ))}
        {form("Cấp quyền kho có hạn", "/grants", [
          f("userId", "Người được cấp", "text", {
            options: opts(data.users.filter((u) => u.role !== "admin")),
          }),
          f("locationId", "Phạm vi kho", "text", { options: locations }),
          f("permission", "Quyền nghiệp vụ", "text", {
            options: [
              ["inventory.view", "Xem kho"],
              ["inventory.receive", "Nhập / nhận hàng"],
              ["inventory.dispatch", "Xuất điều chuyển"],
              ["inventory.transfer.request", "Đề nghị điều chuyển"],
              ["inventory.transfer.approve", "Duyệt điều chuyển"],
              ["inventory.count", "Ghi kiểm kê"],
              ["inventory.adjust.approve", "Duyệt chênh lệch"],
              ["reward.fulfill", "Phát quà tại điểm"],
            ],
          }),
          f("startsAt", "Bắt đầu", "datetime-local"),
          f("endsAt", "Kết thúc", "datetime-local"),
          reason,
        ])}
        {data.permissions
          .filter((g) => g.inventoryLocationId)
          .map((g) => (
            <article key={g.id}>
              <p>
                {g.userName} · {g.permission} · {locName(g.inventoryLocationId)}{" "}
                · {g.effectiveStatus}
              </p>
              {g.status === "active" && (
                <button
                  disabled={busy}
                  onClick={() => {
                    if (note.trim())
                      run(() =>
                        requestBackend(
                          `/api/admin/permissions/${g.id}/revoke`,
                          { method: "POST", body: { reason: note } },
                        ),
                      );
                    else setError("Nhập lý do thu hồi.");
                  }}
                >
                  Thu hồi quyền kho
                </button>
              )}
            </article>
          ))}
      </details>
      {!data.active && (
        <section>
          <h2>Đối chiếu số đầu kỳ</h2>
          <button disabled={busy} onClick={() => action("/abort-preparation")}>
            Trở về chuẩn bị sau khi đã hủy số đầu kỳ
          </button>
          <p>
            Ghi số đầu kỳ sẽ mở cửa sổ chuyển đổi và tạm dừng tạo/phát quà. Số
            chưa phân bổ không được coi là hàng có thể phát.
          </p>
          <table>
            <thead>
              <tr>
                <th>Quà</th>
                <th>Sổ chung</th>
                <th>Đã phân bổ</th>
                <th>Đang giữ cũ</th>
              </tr>
            </thead>
            <tbody>
              {data.report.rewards.map((r) => (
                <tr key={r.id}>
                  <td>{r.title}</td>
                  <td>{r.stock ?? "Chưa kiểm đếm"}</td>
                  <td>{r.allocated}</td>
                  <td>{r.reserved}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p>
            {data.report.pendingLegacy} yêu cầu cũ sẽ hết hiệu lực khi chuyển
            đổi; không trừ hay hoàn thêm điểm.
          </p>
          {form("Ghi số đầu kỳ và mở cửa sổ chuyển đổi", "/openings", [
            f("locationId", "Kho đã kiểm đếm", "text", { options: locations }),
            f("rewardId", "Quà kiểm đếm", "text", { options: rewards }),
            f("quantity", "Số phân bổ tại kho", "number", { min: 0 }),
            f(
              "declaredTotal",
              "Tổng kiểm đếm nếu sổ cũ chưa theo dõi",
              "number",
              { min: 0, optional: true },
            ),
            f("reference", "Mã chứng từ mới, duy nhất"),
            reason,
          ])}
          {(data.report.openings || []).map((o) => (
            <article key={o.id}>
              <p>
                {o.reference} · {locName(o.locationId)} · {o.quantity}
              </p>
              <button
                disabled={busy}
                onClick={() => action(`/openings/${o.id}/cancel`)}
              >
                Hủy số đầu kỳ sai và nhập lại
              </button>
            </article>
          ))}
          <label>
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
            />{" "}
            Đã kiểm đếm, ánh xạ điểm nhận và đối chiếu đủ số đầu kỳ
          </label>
          <button
            disabled={busy || !confirmed}
            onClick={() => action("/activate")}
          >
            Chuyển sang giữ và phát theo kho
          </button>
        </section>
      )}
      <h2>Tồn, giữ và cách ly</h2>
      <table>
        <thead>
          <tr>
            <th>Kho</th>
            <th>Quà</th>
            <th>Dùng được</th>
            <th>Đang giữ</th>
            <th>Khả dụng</th>
            <th>Cách ly</th>
          </tr>
        </thead>
        <tbody>
          {data.balances.map((r) => (
            <tr key={r.locationId + r.rewardId}>
              <td>
                <button onClick={() => ledger(r.locationId)}>
                  {locName(r.locationId)}
                </button>
              </td>
              <td>{r.title}</td>
              <td>{r.usable}</td>
              <td>{r.reserved}</td>
              <td>{r.available}</td>
              <td>{r.quarantine}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.holds.map((h) => (
        <p key={h.batchId + h.rewardId}>
          Giữ cho {h.recipientName} ·{" "}
          {data.rewards.find((r) => r.id === h.rewardId)?.title} × {h.quantity}{" "}
          · {locName(h.inventoryLocationId)} · đến{" "}
          {new Date(h.expiresAt).toLocaleString("vi-VN")}
        </p>
      ))}
      {data.active && (
        <>
          {form(
            "Đổi nơi nhận quà đang giữ",
            "/relocate",
            [
              f("batchId", "Lô đổi điểm chờ nhận", "text", {
                options: (data.grants || [])
                  .filter(
                    (g) =>
                      g.status === "pending" &&
                      g.sourceKind === "points_redemption",
                  )
                  .map((g) => [
                    g.id,
                    `${g.userName} · ${g.items.map((i) => i.rewardTitle).join(", ")}`,
                  ]),
              }),
              f("pickupBinId", "Điểm nhận mới", "text", {
                options: opts(data.bins.filter((b) => b.inventoryLocationId)),
              }),
              reason,
            ],
            (v) => ({
              ...v,
              expectedLocationId: data.grants.find((g) => g.id === v.batchId)
                .inventoryLocationId,
            }),
            true,
          )}
          {form(
            "Nhập hàng có chứng từ",
            "/receipts",
            [
              f("locationId", "Kho nhập", "text", { options: locations }),
              f("rewardId", "Quà nhập", "text", { options: rewards }),
              f("quantity", "Số thực nhập", "number"),
              reason,
            ],
            (v) => v,
            true,
          )}
          {form(
            "Đề nghị điều chuyển",
            "/transfers",
            [
              f("sourceId", "Kho giao", "text", { options: locations }),
              f("destinationId", "Kho nhận", "text", { options: locations }),
              f("rewardId", "Quà điều chuyển", "text", { options: rewards }),
              f("quantity", "Số lượng chuyển", "number"),
              f("reference", "Mã phiếu duy nhất"),
              reason,
            ],
            (v) => ({
              sourceId: v.sourceId,
              destinationId: v.destinationId,
              reference: v.reference,
              reason: v.reason,
              items: [{ rewardId: v.rewardId, quantity: v.quantity }],
            }),
          )}
          <h2>Chứng từ điều chuyển</h2>
          {data.transfers.map((t) => (
            <article key={t.id}>
              <h3>
                {t.reference} · {names[t.status]}
              </h3>
              <p>
                {locName(t.sourceId)} → {locName(t.destinationId)} · hạn giữ{" "}
                {new Date(t.expiresAt).toLocaleString("vi-VN")}
              </p>
              {t.lines.map((l) => (
                <p key={l.id}>
                  {l.title} × {l.quantity} · nhận tốt {l.receivedGood}, hỏng{" "}
                  {l.receivedDamaged}, thiếu đã chốt {l.writtenOff}
                </p>
              ))}
              {t.status === "submitted" && (
                <button
                  disabled={busy}
                  onClick={() => action(`/transfers/${t.id}/approve`)}
                >
                  Duyệt điều chuyển độc lập
                </button>
              )}
              {t.status === "approved" && (
                <button
                  disabled={busy}
                  onClick={() => action(`/transfers/${t.id}/dispatch`)}
                >
                  Xác nhận giao hàng
                </button>
              )}
              {["submitted", "approved"].includes(t.status) && (
                <button
                  disabled={busy}
                  onClick={() => action(`/transfers/${t.id}/cancel`)}
                >
                  Hủy và giải phóng giữ
                </button>
              )}
              {["dispatched", "partially_received"].includes(t.status) && (
                <TransferReceipt t={t} run={run} post={post} busy={busy} />
              )}{" "}
              {["received", "partially_received", "dispatched"].includes(
                t.status,
              ) && (
                <details>
                  <summary>Chốt phiếu và chênh lệch</summary>
                  <p>
                    Phần còn thiếu được ghi mất/thiếu trên chứng từ, không tự
                    nhập lại kho nguồn.
                  </p>
                  <button
                    disabled={busy}
                    onClick={() =>
                      action(`/transfers/${t.id}/close`, {
                        acceptShortage: true,
                      })
                    }
                  >
                    Chốt kết quả có lý do
                  </button>
                </details>
              )}
            </article>
          ))}
          {form("Mở phiên kiểm kê", "/counts", [
            f("locationId", "Kho kiểm kê", "text", { options: locations }),
            f("rewardId", "Quà kiểm kê", "text", { options: rewards }),
            reason,
          ])}
          <h2>Kiểm kê và chênh lệch</h2>
          {data.counts.map((c) => (
            <article key={c.id}>
              <h3>
                {locName(c.locationId)} · {c.title} ·{" "}
                {names[c.effectiveStatus] || c.effectiveStatus}
              </h3>
              <p>
                Sổ: {c.expectedUsable} dùng được, {c.expectedQuarantine} cách
                ly. Đếm: {c.countedUsable ?? "Chưa ghi"} /{" "}
                {c.countedQuarantine ?? "Chưa ghi"}.
              </p>
              {c.effectiveStatus === "counting" && (
                <>
                  {form("Ghi số đếm", "/counts/" + c.id + "/record", [
                    f("usable", "Số dùng được đếm thực tế", "number", {
                      min: 0,
                    }),
                    f("quarantine", "Số cách ly đếm thực tế", "number", {
                      min: 0,
                    }),
                    reason,
                  ])}
                  <button
                    disabled={busy}
                    onClick={() => action(`/counts/${c.id}/approve`)}
                  >
                    Duyệt số đếm độc lập
                  </button>
                </>
              )}
              {c.status === "counting" && (
                <button
                  disabled={busy}
                  onClick={() => action(`/counts/${c.id}/cancel`)}
                >
                  Hủy phiên và bỏ khóa kiểm kê
                </button>
              )}
            </article>
          ))}
        </>
      )}
      {history.length > 0 && (
        <section>
          <h2>Sổ biến động · {locName(historyLocation)}</h2>
          {history.map((m) => (
            <p key={m.id}>
              #{m.id} · {m.title} · dùng được {m.usableDelta >= 0 ? "+" : ""}
              {m.usableDelta} · cách ly {m.quarantineDelta >= 0 ? "+" : ""}
              {m.quarantineDelta} · {m.reason} · chứng từ {m.reference}
            </p>
          ))}
          {cursor && (
            <button onClick={() => ledger(historyLocation, true)}>
              Xem biến động cũ hơn
            </button>
          )}
        </section>
      )}
    </div>
  );
}
