import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  confirmPartnerHandover,
  loadPartnerHandover,
} from "../services/operationsStore";

export default function PartnerHandoverPage() {
  const { token } = useParams();
  const [batch, setBatch] = useState(null);
  const [items, setItems] = useState({});
  const [receivedBy, setReceivedBy] = useState("");
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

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
        if (active) setMessage(error.message);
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
  const update = (id, key, value) =>
    setItems((current) => ({
      ...current,
      [id]: { ...current[id], [key]: value },
    }));

  return (
    <main
      className="eg-page"
      style={{ maxWidth: 880, margin: "32px auto", padding: 20 }}
    >
      <section className="eg-card">
        <p>Eco-loop Campus</p>
        <h1>Xác nhận nhận vật liệu tái chế</h1>
        {message && (
          <p role="status" className="eg-alert">
            {message}
          </p>
        )}
        {!batch && !message && <p>Đang tải lô bàn giao...</p>}
        {batch && (
          <>
            <h2>{batch.partnerName}</h2>
            <p>Mã lô {batch.id}</p>
            {batch.note && <p>{batch.note}</p>}
            {confirmed ? (
              <p>
                {batch.receivedBy} đã xác nhận lúc{" "}
                {new Date(batch.receivedAt).toLocaleString("vi-VN")}.
              </p>
            ) : (
              <form className="eg-form" onSubmit={submit}>
                {batch.items.map((item) => (
                  <fieldset
                    key={item.id}
                    style={{
                      border: "1px solid #dce3df",
                      borderRadius: 10,
                      padding: 16,
                    }}
                  >
                    <legend>
                      {item.wasteTypeName} — {item.binName}
                    </legend>
                    <p>
                      Bàn giao {item.sentQuantity} {item.unit}, khối lượng cân{" "}
                      {item.sentWeightKg} kg.
                    </p>
                    <label>
                      Số lượng thực nhận ({item.unit})
                      <input
                        aria-label={`Số lượng thực nhận ${item.id}`}
                        required
                        type="number"
                        min="0"
                        max="1000000000"
                        step="any"
                        value={items[item.id]?.receivedQuantity ?? ""}
                        onChange={(event) =>
                          update(
                            item.id,
                            "receivedQuantity",
                            event.target.value,
                          )
                        }
                      />
                    </label>
                    <label>
                      Khối lượng thực nhận (kg)
                      <input
                        aria-label={`Khối lượng thực nhận ${item.id}`}
                        required
                        type="number"
                        min="0"
                        max="1000000000"
                        step="0.001"
                        value={items[item.id]?.receivedWeightKg ?? ""}
                        onChange={(event) =>
                          update(
                            item.id,
                            "receivedWeightKg",
                            event.target.value,
                          )
                        }
                      />
                    </label>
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
                  Ghi chú tiếp nhận và lý do chênh lệch
                  <textarea
                    maxLength={2000}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                  />
                </label>
                <p>
                  Hãy đối chiếu vật liệu thực tế. Mọi chênh lệch số lượng hoặc
                  khối lượng cần được giải thích trong ghi chú.
                </p>
                <button
                  type="submit"
                  className="eg-primary-btn"
                  disabled={busy}
                >
                  {busy ? "Đang ghi nhận..." : "Xác nhận thực nhận"}
                </button>
              </form>
            )}
          </>
        )}
      </section>
    </main>
  );
}
