import "../styles/models.css";
import { ArrowsClockwise, Plus } from "@phosphor-icons/react";
import { useCallback, useEffect, useState } from "react";
import { getWasteLabel } from "../data/wasteConfig";
import { requestBackend } from "../services/supabaseStore";
import Modal from "./Modal";

const dateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "short", timeStyle: "short" });
const numberFormatter = new Intl.NumberFormat("vi-VN");
const percentFormatter = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });

const formatDate = value => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormatter.format(date);
};
const formatWith = (formatter, value) =>
  value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : formatter.format(Number(value));

const NOT_READY = "Danh sách phiên bản model chưa sẵn sàng. Hãy tải lại sau khi nâng cấp máy chủ.";
const errorMessages = {
  MODEL_VALIDATION_FAILED: "Không chạy được tệp model, hoặc ảnh đầu vào và số lớp không khớp với hệ thống.",
  MODEL_ARTIFACT_CHANGED: "Tệp model đã thay đổi so với lúc đăng ký. Kiểm tra lại tệp trên máy chủ rồi đăng ký thành phiên bản mới.",
  MODEL_CLASSES_MISMATCH: "Thứ tự lớp của model không khớp với hệ thống hiện tại.",
  INVALID_MODEL_METRICS: "Độ chính xác phải nằm trong khoảng 0–1 và số mẫu phải là số nguyên dương.",
  INVALID_MODEL_ARTIFACT: "Tên tệp model không hợp lệ. Chỉ nhận tệp .h5 hoặc .keras.",
  MODEL_ARTIFACT_NOT_FOUND: "Không tìm thấy tệp model trên máy chủ.",
};
const errorText = error => errorMessages[error.message] || error.message;

const initialForm = { name: "", artifactName: "", evaluationNote: "", accuracy: "", sampleCount: "" };

async function fetchVersions() {
  const { data } = await requestBackend("/api/admin/models");
  if (!Array.isArray(data?.classKeys)) throw new Error(NOT_READY);
  return data;
}

export default function ModelVersionsPanel() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  // Lỗi của thao tác đang mở nằm ngay trong hộp thoại để không mất nội dung đã nhập.
  const [dialogError, setDialogError] = useState("");
  const [registerOpen, setRegisterOpen] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [classOrderConfirmed, setClassOrderConfirmed] = useState(false);
  const [confirmVersion, setConfirmVersion] = useState(null);
  const [activateNote, setActivateNote] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setData(await fetchVersions());
    } catch (error) {
      setLoadError(errorText(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const submit = async (request, onDone, successMessage) => {
    setBusy(true);
    setDialogError("");
    setNotice("");
    try {
      await request();
    } catch (error) {
      setDialogError(errorText(error));
      setBusy(false);
      return;
    }
    setBusy(false);
    onDone();
    setNotice(successMessage);
    await load();
  };

  const openRegister = () => {
    setForm(initialForm);
    setClassOrderConfirmed(false);
    setDialogError("");
    setRegisterOpen(true);
  };

  const openActivate = version => {
    setActivateNote("");
    setDialogError("");
    setConfirmVersion(version);
  };

  const handleRegister = event => {
    event.preventDefault();
    const metrics = {};
    if (form.accuracy !== "") metrics.accuracy = Number(form.accuracy);
    if (form.sampleCount !== "") metrics.sampleCount = Number(form.sampleCount);
    void submit(
      () => requestBackend("/api/admin/models/register", {
        method: "POST",
        body: {
          name: form.name,
          artifactName: form.artifactName,
          evaluationNote: form.evaluationNote,
          classKeys: data.classKeys,
          metrics,
        },
      }),
      () => setRegisterOpen(false),
      `Đã đăng ký ${form.name}. Phiên bản chỉ được dùng sau khi bạn kích hoạt.`,
    );
  };

  const handleActivate = event => {
    event.preventDefault();
    const version = confirmVersion;
    void submit(
      () => requestBackend(`/api/admin/models/${version.id}/activate`, {
        method: "POST",
        body: { note: activateNote.trim() },
      }),
      () => setConfirmVersion(null),
      `Đã kích hoạt ${version.name}. Lượt nhận diện tiếp theo sẽ dùng phiên bản này.`,
    );
  };

  const updateForm = updates => setForm(current => ({ ...current, ...updates }));
  const activeDeployment = data?.deployments.find(item => item.id === data.activeDeploymentId);
  const activeVersionId = activeDeployment?.versionId ?? data?.serving?.versionId;

  return (
    <>
      <section className="eg-card" aria-busy={loading}>
        <div className="eg-card-head">
          <div>
            <h2>Phiên bản model</h2>
            <p>Hệ thống chạy thử và đối chiếu mã SHA-256 của tệp trước khi cho phép đưa vào dùng.</p>
          </div>
          <div className="eg-button-row">
            <button type="button" className="eg-secondary-btn" disabled={busy || loading} onClick={() => void load()}>
              <ArrowsClockwise size={16} aria-hidden="true" />
              Làm mới
            </button>
            <button type="button" className="eg-primary-btn" disabled={busy || !data} onClick={openRegister}>
              <Plus size={16} aria-hidden="true" />
              Đăng ký phiên bản
            </button>
          </div>
        </div>

        {notice && <div role="status" className="eg-alert is-success eg-model-notice">{notice}</div>}
        {loadError && (
          <div role="alert" className="eg-alert has-action eg-model-notice">
            <span>{loadError}</span>
            <button type="button" className="eg-small-btn" onClick={() => void load()}>Thử lại</button>
          </div>
        )}

        {!data && loading && <div className="eg-muted-block">Đang tải danh sách phiên bản...</div>}

        {data && data.versions.length === 0 && (
          <div className="eg-empty">
            <strong>Chưa đăng ký phiên bản nào</strong>
            <span>Hệ thống đang dùng model cài sẵn trên máy chủ. Đăng ký phiên bản để theo dõi số lượt nhận diện, độ trễ và có thể quay lại bản cũ.</span>
          </div>
        )}

        {data && data.versions.length > 0 && (
          <ul className="eg-version-list">
            {data.versions.map(version => {
              const isActive = version.id === activeVersionId;
              return (
                <li key={version.id} className={`eg-version-item${isActive ? " is-active" : ""}`}>
                  <div className="eg-version-head">
                    <div>
                      <h3>{version.name}</h3>
                      {version.evaluationNote && <p>{version.evaluationNote}</p>}
                    </div>
                    {isActive ? (
                      <span className="eg-badge is-active">Đang dùng</span>
                    ) : (
                      <button
                        type="button"
                        className="eg-small-btn"
                        disabled={busy}
                        onClick={() => openActivate(version)}
                        aria-label={`Kích hoạt ${version.name}`}
                      >
                        Kích hoạt
                      </button>
                    )}
                  </div>
                  <dl className="eg-version-stats">
                    <div><dt>Lượt nhận diện</dt><dd>{formatWith(numberFormatter, version.inferenceCount)}</dd></div>
                    <div><dt>Độ tin cậy trung bình</dt><dd>{formatWith(percentFormatter, version.meanConfidence)}</dd></div>
                    <div><dt>Độ trễ trung bình</dt><dd>{version.meanLatencyMs == null ? "—" : `${numberFormatter.format(Math.round(version.meanLatencyMs))} ms`}</dd></div>
                    <div><dt>Độ chính xác khai báo</dt><dd>{formatWith(percentFormatter, version.metrics?.accuracy)}</dd></div>
                    <div><dt>Số mẫu đánh giá</dt><dd>{formatWith(numberFormatter, version.metrics?.sampleCount)}</dd></div>
                  </dl>
                  <p className="eg-version-file">
                    {version.artifactName} · SHA-256 <code>{version.sha256}</code>
                  </p>
                </li>
              );
            })}
          </ul>
        )}

        {data?.deployments.length > 0 && (
          <div className="eg-deploy-history">
            <h3>Lịch sử kích hoạt</h3>
            <ul className="eg-deploy-list">
              {data.deployments.map(item => (
                <li key={item.id}>
                  <div>
                    <span className="eg-cell-main">{item.name}</span>
                    {item.note && <span className="eg-cell-sub">{item.note}</span>}
                  </div>
                  <time dateTime={item.createdAt}>{formatDate(item.createdAt)}</time>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <Modal open={registerOpen} title="Đăng ký phiên bản model" onClose={() => !busy && setRegisterOpen(false)}>
        {data && (
          <form className="eg-form" onSubmit={handleRegister}>
            {dialogError && <div role="alert" className="eg-alert eg-wide-field">{dialogError}</div>}
            <label>
              Tên phiên bản
              <input
                required
                maxLength={200}
                value={form.name}
                placeholder="Ví dụ: Bản tháng 12"
                onChange={event => updateForm({ name: event.target.value })}
              />
            </label>
            <label>
              Tệp model trên máy chủ
              <select required value={form.artifactName} onChange={event => updateForm({ artifactName: event.target.value })}>
                <option value="">Chọn tệp</option>
                {data.artifacts.map(item => (
                  <option key={item.name} value={item.name}>
                    {item.name} ({(item.size / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB)
                  </option>
                ))}
              </select>
              {data.artifacts.length === 0 && <small>Chưa có tệp .h5 hoặc .keras nào trong thư mục model của máy chủ.</small>}
            </label>
            <label className="eg-wide-field">
              Căn cứ đánh giá
              <textarea
                required
                maxLength={2000}
                value={form.evaluationNote}
                placeholder="Tập ảnh kiểm thử, cách đánh giá và hạn chế đã biết"
                onChange={event => updateForm({ evaluationNote: event.target.value })}
              />
            </label>
            <label>
              Độ chính xác (không bắt buộc)
              <input
                type="number"
                min="0"
                max="1"
                step="0.0001"
                value={form.accuracy}
                placeholder="0,89"
                onChange={event => updateForm({ accuracy: event.target.value })}
              />
              <small>Từ 0 đến 1, do người đánh giá cung cấp.</small>
            </label>
            <label>
              Số mẫu đánh giá (không bắt buộc)
              <input
                type="number"
                min="1"
                max="1000000000"
                step="1"
                value={form.sampleCount}
                placeholder="500"
                onChange={event => updateForm({ sampleCount: event.target.value })}
              />
            </label>
            <div className="eg-wide-field eg-class-order">
              <span>Thứ tự lớp hệ thống đang dùng</span>
              <ol>
                {data.classKeys.map(key => <li key={key} title={getWasteLabel(key)}>{key}</li>)}
              </ol>
              <label className="eg-switch">
                <input
                  type="checkbox"
                  required
                  checked={classOrderConfirmed}
                  onChange={event => setClassOrderConfirmed(event.target.checked)}
                />
                Tệp model được huấn luyện theo đúng thứ tự lớp này
              </label>
            </div>
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" disabled={busy} onClick={() => setRegisterOpen(false)}>Hủy</button>
              <button type="submit" className="eg-primary-btn" disabled={busy}>
                {busy ? "Đang chạy thử tệp..." : "Kiểm tra và đăng ký"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal open={Boolean(confirmVersion)} title="Kích hoạt phiên bản" onClose={() => !busy && setConfirmVersion(null)}>
        {confirmVersion && (
          <form className="eg-form is-single" onSubmit={handleActivate}>
            {dialogError && <div role="alert" className="eg-alert">{dialogError}</div>}
            <p>
              <strong>{confirmVersion.name}</strong> sẽ nhận diện tất cả ảnh gửi lên từ bây giờ.
              Bạn có thể kích hoạt lại bản cũ bất cứ lúc nào.
            </p>
            <label>
              Lý do kích hoạt
              <textarea
                required
                maxLength={2000}
                value={activateNote}
                placeholder="Ví dụ: nhận diện chai nhựa tốt hơn trong đợt đánh giá tháng 12"
                onChange={event => setActivateNote(event.target.value)}
              />
              <small>Được lưu vào lịch sử kích hoạt.</small>
            </label>
            <div className="eg-form-actions">
              <button type="button" className="eg-secondary-btn" disabled={busy} onClick={() => setConfirmVersion(null)}>Hủy</button>
              <button type="submit" className="eg-primary-btn" disabled={busy || !activateNote.trim()}>
                {busy ? "Đang kích hoạt..." : "Xác nhận kích hoạt"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
