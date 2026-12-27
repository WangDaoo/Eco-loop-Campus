import { useEffect, useState } from "react";
import { requestBackend } from "../services/supabaseStore";

const errors = {
  MODEL_VALIDATION_FAILED:
    "Model không tải được hoặc không đúng đầu vào 224×224×3 và số lớp hiện tại.",
  MODEL_ARTIFACT_CHANGED:
    "Tệp model đã thay đổi so với SHA-256 đã đăng ký. Hãy kiểm tra artifact và đăng ký phiên bản mới.",
  MODEL_CLASSES_MISMATCH: "Thứ tự lớp của model không khớp ứng dụng hiện tại.",
  INVALID_MODEL_METRICS:
    "Kiểm tra accuracy, F1 trong khoảng 0–1 và số mẫu là số nguyên.",
  MODEL_ARTIFACT_NOT_FOUND:
    "Không tìm thấy artifact trong thư mục model máy chủ.",
};
export default function ModelVersionsPanel() {
  const [data, setData] = useState(null),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [form, setForm] = useState({
    name: "",
    artifactName: "",
    evaluationNote: "",
    accuracy: "",
    sampleCount: "",
  });
  const [note, setNote] = useState("");
  const [classOrderConfirmed, setClassOrderConfirmed] = useState(false);
  useEffect(() => {
    let active = true;
    requestBackend("/api/admin/models")
      .then((r) => {
        if (!Array.isArray(r.data?.classKeys))
          throw new Error(
            "Sổ phiên bản model chưa sẵn sàng. Hãy tải lại sau khi nâng cấp máy chủ.",
          );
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
      const result = (await requestBackend("/api/admin/models")).data;
      if (!Array.isArray(result?.classKeys))
        throw new Error("Sổ phiên bản model chưa sẵn sàng.");
      setData(result);
      setMessage(
        "Đã lưu. Các tiến trình máy chủ dùng cấu hình mới ở lần nhận diện tiếp theo.",
      );
    } catch (e) {
      setMessage(errors[e.message] || e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="eg-card eg-daily-tools">
      <h2>Phiên bản model và lịch sử kích hoạt</h2>
      <button
        disabled={busy}
        type="button"
        onClick={() => void run(async () => {})}
      >
        Tải lại sổ model
      </button>
      <p>
        Artifact được quản trị viên đặt trong thư mục model máy chủ. Hệ thống
        kiểm tra SHA-256, đầu vào, đầu ra và chạy thử trước khi kích hoạt.
      </p>
      {message && <p role="status">{message}</p>}
      {!data ? (
        <p>Đang tải sổ model…</p>
      ) : (
        <>
          <p>Thứ tự lớp · {data.classKeys.join(", ")}</p>
          <p>
            Cấu hình kích hoạt ·{" "}
            {data.activeDeploymentId ?? "Model mặc định khi khởi động"} · Tiến
            trình hiện tại đã dùng ·{" "}
            {data.serving?.name || "Chưa nhận diện bằng phiên bản đăng ký"}
          </p>
          <form
            className="eg-form"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const metrics = {};
                if (form.accuracy !== "")
                  metrics.accuracy = Number(form.accuracy);
                if (form.sampleCount !== "")
                  metrics.sampleCount = Number(form.sampleCount);
                await requestBackend("/api/admin/models/register", {
                  method: "POST",
                  body: {
                    name: form.name,
                    artifactName: form.artifactName,
                    evaluationNote: form.evaluationNote,
                    classKeys: data.classKeys,
                    metrics,
                  },
                });
                setForm({
                  name: "",
                  artifactName: "",
                  evaluationNote: "",
                  accuracy: "",
                  sampleCount: "",
                });
                setClassOrderConfirmed(false);
              });
            }}
          >
            <fieldset
              disabled={busy}
              style={{ display: "grid", gap: 12, border: 0 }}
            >
              <legend>Đăng ký artifact đã đánh giá</legend>
              <label>
                <input
                  type="checkbox"
                  required
                  checked={classOrderConfirmed}
                  onChange={(e) => setClassOrderConfirmed(e.target.checked)}
                />{" "}
                Tôi đã đối chiếu thứ tự lớp ở trên với cấu hình huấn luyện của
                artifact.
              </label>
              <label>
                Tên phiên bản{" "}
                <input
                  required
                  maxLength={200}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                />
              </label>
              <label>
                Artifact trên máy chủ{" "}
                <select
                  required
                  value={form.artifactName}
                  onChange={(e) =>
                    setForm({ ...form, artifactName: e.target.value })
                  }
                >
                  <option value="">Chọn artifact…</option>
                  {data.artifacts.map((a) => (
                    <option key={a.name} value={a.name}>
                      {a.name} · {(a.size / 1024 / 1024).toFixed(1)} MB
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Căn cứ đánh giá, tập dữ liệu và hạn chế{" "}
                <textarea
                  required
                  maxLength={2000}
                  value={form.evaluationNote}
                  onChange={(e) =>
                    setForm({ ...form, evaluationNote: e.target.value })
                  }
                />
              </label>
              <label>
                Accuracy do người đánh giá cung cấp (0–1, tùy chọn){" "}
                <input
                  type="number"
                  min="0"
                  max="1"
                  step="0.0001"
                  value={form.accuracy}
                  onChange={(e) =>
                    setForm({ ...form, accuracy: e.target.value })
                  }
                />
              </label>
              <label>
                Số mẫu đánh giá (tùy chọn){" "}
                <input
                  type="number"
                  min="1"
                  max="1000000000"
                  step="1"
                  value={form.sampleCount}
                  onChange={(e) =>
                    setForm({ ...form, sampleCount: e.target.value })
                  }
                />
              </label>
              <button type="submit">Kiểm tra và đăng ký</button>
            </fieldset>
          </form>
          <label>
            Lý do kích hoạt / chuyển lại{" "}
            <textarea
              required
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <ul>
            {data.versions.map((v) => (
              <li key={v.id}>
                <strong>{v.name}</strong> · {v.artifactName}
                <p>
                  SHA-256{" "}
                  <code style={{ overflowWrap: "anywhere" }}>{v.sha256}</code>
                </p>
                <p>{v.evaluationNote}</p>
                <p>
                  Accuracy khai báo {v.metrics.accuracy ?? "Chưa có"} · Số mẫu
                  khai báo {v.metrics.sampleCount ?? "Chưa có"}
                </p>
                <p>
                  {v.inferenceCount} lượt nhận diện bằng phiên bản này ·
                  Confidence trung bình{" "}
                  {v.meanConfidence === null
                    ? "—"
                    : Number(v.meanConfidence).toFixed(3)}{" "}
                  · Độ trễ trung bình{" "}
                  {v.meanLatencyMs === null
                    ? "—"
                    : `${Number(v.meanLatencyMs).toFixed(0)} ms`}
                </p>
                <button
                  type="button"
                  disabled={busy || !note.trim()}
                  onClick={() =>
                    void run(() =>
                      requestBackend(`/api/admin/models/${v.id}/activate`, {
                        method: "POST",
                        body: { note },
                      }),
                    )
                  }
                >
                  Kích hoạt / chuyển lại {v.name}
                </button>
              </li>
            ))}
          </ul>
          <h3>Lịch sử triển khai</h3>
          <ol>
            {data.deployments.map((d) => (
              <li key={d.id}>
                {d.name} · {new Date(d.createdAt).toLocaleString("vi-VN")} ·{" "}
                {d.note}
                {d.id === data.activeDeploymentId ? " · Đang được chọn" : ""}
              </li>
            ))}
          </ol>
          <p>
            Confidence trung bình là độ tự tin của model, chưa phải độ chính xác
            đã kiểm chứng. Model chạy cục bộ trên điện thoại cần phát hành APK
            riêng.
          </p>
        </>
      )}
    </section>
  );
}
