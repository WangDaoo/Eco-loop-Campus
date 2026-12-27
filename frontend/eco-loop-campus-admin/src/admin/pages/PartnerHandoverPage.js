import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { CheckCircle, WarningCircle } from "@phosphor-icons/react";
import {
  confirmPartnerHandover,
  loadPartnerHandover,
} from "../services/operationsStore";
import "../styles/handover.css";

const showNumber = (value) =>
  Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 3 });

const showTime = (value) =>
  new Date(value).toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

/** Trả về chênh lệch giữa thực nhận và bàn giao, bỏ qua ô chưa nhập xong. */
function receivedGap(received, sent) {
  if (received === undefined || received === "") return 0;
  return Math.round((Number(received) - Number(sent)) * 1000) / 1000 || 0;
}

function Gap({ value, unit }) {
  if (!value) return null;
  return (
    <small className="eg-handover-gap">
      {value > 0 ? "Nhiều hơn" : "Thiếu"} {showNumber(Math.abs(value))} {unit}
    </small>
  );
}

export default function PartnerHandoverPage() {
  const { token } = useParams();
  const [batch, setBatch] = useState(null);
  const [items, setItems] = useState({});
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    let active = true;
    loadPartnerHandover(token)
      .then((result) => {
        if (!active) return;
        setBatch(result.data);
        setItems(
          Object.fromEntries(
            result.data.items.map((item) => [
              item.id,
              {
                receivedQuantity: String(item.sentQuantity),
                receivedWeightKg: String(item.sentWeightKg),
              },
            ]),
          ),
        );
      })
      .catch((error) => {
        if (active) {
          setMessage(error.message);
          setLoadError(true);
        }
      });
    return () => {
      active = false;
    };
  }, [token]);

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await confirmPartnerHandover(token, {
        receivedBy,
        note,
        items: Object.entries(items).map(([id, values]) => ({ id, ...values })),
      });
      setBatch(result.data);
      setConfirmed(true);
      setMessage("Đã ghi nhận xác nhận thực nhận. Cảm ơn đơn vị đã phối hợp.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  };

  const updateItem = (id, key, value) =>
    setItems((current) => ({
      ...current,
      [id]: { ...current[id], [key]: value },
    }));

  const hasGap = Boolean(
    batch?.items.some(
      (item) =>
        receivedGap(items[item.id]?.receivedQuantity, item.sentQuantity) ||
        receivedGap(items[item.id]?.receivedWeightKg, item.sentWeightKg),
    ),
  );

  return (
    <div className="eg-handover-page">
      <div className="eg-handover-wrap">
        {/* Thương hiệu */}
        <div className="eg-handover-brand">
          <div className="eg-handover-brand-mark">
            <img src={`${process.env.PUBLIC_URL || ""}/icon.svg`} alt="" />
          </div>
          <div className="eg-handover-brand-text">
            <strong>Eco-loop Campus</strong>
            <span>UTEHY · Hệ thống tái chế</span>
          </div>
        </div>

        {/* Trạng thái tải */}
        {!batch && !loadError && (
          <section className="eg-card">
            <div className="eg-handover-state">
              <p className="eg-cell-none">Đang tải thông tin lô bàn giao…</p>
            </div>
          </section>
        )}

        {/* Trạng thái lỗi / hết hạn / không hợp lệ */}
        {loadError && (
          <section className="eg-card">
            <div className="eg-handover-state">
              <div className="eg-handover-state-icon">
                <WarningCircle size={28} weight="fill" aria-hidden="true" />
              </div>
              <h2>Liên kết không hợp lệ</h2>
              <p role="status">
                {message ||
                  "Liên kết này đã hết hạn, đã được sử dụng, hoặc không tồn tại. Hãy liên hệ với trường để nhận liên kết mới."}
              </p>
            </div>
          </section>
        )}

        {/* Nội dung chính */}
        {batch && (
          <section className="eg-card">
            <div className="eg-handover-heading">
              <h1>{confirmed ? "Phiếu nhận vật liệu" : "Xác nhận đã nhận vật liệu"}</h1>
              <h2>{batch.partnerName}</h2>
              <p className="eg-handover-meta">
                <span title={batch.id}>Mã lô {batch.id.slice(0, 8)}</span>
                {batch.dispatchedAt && <span>Giao lúc {showTime(batch.dispatchedAt)}</span>}
              </p>
              {batch.note && <p>{batch.note}</p>}
            </div>

            {/* Đã xác nhận */}
            {confirmed ? (
              <div className="eg-handover-success">
                <div className="eg-handover-success-icon">
                  <CheckCircle size={30} weight="fill" aria-hidden="true" />
                </div>
                <h2>Xác nhận thành công</h2>
                <p role="status">{message}</p>
                <p>
                  {batch.receivedBy} · {showTime(batch.receivedAt)}
                </p>
              </div>
            ) : (
              <form
                className="eg-form is-single"
                style={{ marginTop: 20 }}
                onSubmit={submit}
              >
                {/* Từng vật liệu */}
                {batch.items.map((item) => (
                  <fieldset key={item.id} className="eg-handover-item">
                    <legend>
                      {item.wasteTypeName}
                      <span>{item.binName}</span>
                    </legend>
                    <p className="eg-handover-sent-info">
                      Trường giao{" "}
                      <strong>
                        {showNumber(item.sentQuantity)} {item.unit}
                      </strong>
                      , cân được <strong>{showNumber(item.sentWeightKg)} kg</strong>
                    </p>
                    <div className="eg-handover-fields">
                      <label>
                        Thực nhận ({item.unit})
                        <input
                          aria-label={`Số lượng thực nhận ${item.id}`}
                          required
                          type="number"
                          min="0"
                          max="1000000000"
                          step="any"
                          value={items[item.id]?.receivedQuantity ?? ""}
                          onChange={(event) =>
                            updateItem(
                              item.id,
                              "receivedQuantity",
                              event.target.value,
                            )
                          }
                        />
                        <Gap
                          value={receivedGap(items[item.id]?.receivedQuantity, item.sentQuantity)}
                          unit={item.unit}
                        />
                      </label>
                      <label>
                        Cân thực tế (kg)
                        <input
                          aria-label={`Khối lượng thực nhận ${item.id}`}
                          required
                          type="number"
                          min="0"
                          max="1000000000"
                          step="0.001"
                          value={items[item.id]?.receivedWeightKg ?? ""}
                          onChange={(event) =>
                            updateItem(
                              item.id,
                              "receivedWeightKg",
                              event.target.value,
                            )
                          }
                        />
                        <Gap
                          value={receivedGap(items[item.id]?.receivedWeightKg, item.sentWeightKg)}
                          unit="kg"
                        />
                      </label>
                    </div>
                  </fieldset>
                ))}

                <label>
                  Họ tên người nhận
                  <input
                    required
                    maxLength={2000}
                    value={receivedBy}
                    onChange={(event) => setReceivedBy(event.target.value)}
                  />
                </label>
                <label>
                  {hasGap ? "Lý do chênh lệch" : "Ghi chú (không bắt buộc)"}
                  <textarea
                    required={hasGap}
                    maxLength={2000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={3}
                  />
                </label>

                {message && !confirmed && (
                  <p role="status" className="eg-alert">
                    {message}
                  </p>
                )}

                <p className="eg-muted-block">
                  Đối chiếu vật liệu thực tế trước khi xác nhận. Sau khi xác
                  nhận, liên kết này đóng lại và số liệu không sửa được nữa.
                </p>

                <button
                  type="submit"
                  className="eg-primary-btn"
                  disabled={busy}
                  style={{ width: "100%", minHeight: 48 }}
                >
                  {busy ? "Đang ghi nhận…" : "Xác nhận đã nhận"}
                </button>
              </form>
            )}
          </section>
        )}

        <p className="eg-handover-footer">
          Hệ thống Eco-loop Campus · UTEHY
        </p>
      </div>
    </div>
  );
}
