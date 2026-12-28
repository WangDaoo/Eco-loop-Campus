import "../styles/ai-tester.css";
import axios from "axios";
import { Camera, CloudArrowUp } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import StatusBadge from "../components/StatusBadge";
import Toast from "../components/Toast";
import { getBinGroup, getWasteLabel } from "../data/wasteConfig";
import { TOKEN_KEY, getModelSettings, listBins, savePredictionRecord, uploadPredictionImage } from "../services/supabaseStore";

const API_URL = process.env.REACT_APP_API_URL || "http://127.0.0.1:8000";
const AI_QUEUE_POLL_MS = 1000;
const AI_QUEUE_TIMEOUT_MS = 45000;
const BACKEND_HEALTH_MESSAGE = "Chưa kết nối được máy chủ AI. Kiểm tra máy chủ hoặc đường truyền rồi thử lại.";
const DEFAULT_THRESHOLD = 0.65;
const formatPercent = value => `${Math.round(Number(value || 0) * 100)}%`;
const IMAGE_FILE_EXTENSIONS = /\.(avif|bmp|gif|heic|heif|jpe?g|png|webp)$/i;
// Mọi lệnh gọi /predict đều cần phiên đăng nhập, kể cả lúc hỏi lại kết quả trong hàng chờ.
const getAuthHeaders = () => {
  const token = localStorage.getItem(TOKEN_KEY) || "";
  return token ? { Authorization: `Bearer ${token}` } : {};
};
const getPredictionHeaders = () => ({
  headers: { "Content-Type": "multipart/form-data", ...getAuthHeaders() },
});
const isAuthError = error => [401, 403].includes(error?.response?.status);
const isPayloadError = error => [400, 413].includes(error?.response?.status);
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const isImageUpload = selected => {
  if (!selected) return false;
  if (typeof selected.type === "string" && selected.type.startsWith("image/")) return true;
  return IMAGE_FILE_EXTENSIONS.test(selected.name || "");
};

const queueUnsupported = error => {
  const status = error?.response?.status;
  return status === 404 || status === 405 || !error?.response;
};

const queueFull = error => error?.response?.status === 429;

const isBackendConnectionError = error => !error?.response || ["ERR_NETWORK", "ECONNABORTED"].includes(error?.code);

const checkBackendHealth = async () => {
  try {
    await axios.get(`${API_URL}/predict/queue`, { headers: getAuthHeaders() });
  } catch (error) {
    const status = error?.response?.status;
    if (status === 404 || status === 405) {
      try {
        await axios.get(`${API_URL}/`);
        return;
      } catch {
        throw new Error(BACKEND_HEALTH_MESSAGE);
      }
    }
    if (isBackendConnectionError(error)) throw new Error(BACKEND_HEALTH_MESSAGE);
    throw new Error(BACKEND_HEALTH_MESSAGE);
  }
};

export default function AiTesterPage() {
  const location = useLocation();
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState("");
  const [toastTone, setToastTone] = useState("success");
  const [bins, setBins] = useState([]);
  const [cameraOn, setCameraOn] = useState(false);
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const mountedRef = useRef(true);
  const qrBinId = useMemo(() => new URLSearchParams(location.search).get("binId") || "", [location.search]);
  const selectedBin = useMemo(() => bins.find(bin => bin.id === qrBinId) || null, [bins, qrBinId]);

  useEffect(() => {
    if (!qrBinId) return undefined;
    let active = true;
    listBins().then(response => {
      if (!active) return;
      setBins(response.data);
    });
    return () => {
      active = false;
    };
  }, [qrBinId]);

  // Dùng đúng ngưỡng đã lưu ở trang Cài đặt model.
  useEffect(() => {
    let active = true;
    getModelSettings().then(response => {
      if (active && !response.error) setThreshold(response.data.threshold || DEFAULT_THRESHOLD);
    });
    return () => {
      active = false;
    };
  }, []);

  // Rời trang thì tắt camera, nếu không đèn webcam vẫn sáng.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      streamRef.current?.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    };
  }, []);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const runPrediction = async (blob, sourceType = "upload") => {
    const formData = new FormData();
    formData.append("file", blob);
    setLoading(true);
    try {
      const postDirectPrediction = async () => {
        const response = await axios.post(`${API_URL}/predict`, formData, getPredictionHeaders());
        if (!response) throw new Error(BACKEND_HEALTH_MESSAGE);
        return response.data || {};
      };
      const pollQueuedPrediction = async jobId => {
        const deadline = Date.now() + AI_QUEUE_TIMEOUT_MS;
        while (Date.now() <= deadline) {
          const response = await axios.get(`${API_URL}/predict/jobs/${jobId}`, { headers: getAuthHeaders() });
          const payload = response.data || {};
          if (payload.status === "done") return payload;
          if (payload.status === "failed") throw new Error(payload.error || "AI xử lý ảnh không thành công");
          setToastTone("info");
          setToast("AI đang xử lý ảnh…");
          await sleep(AI_QUEUE_POLL_MS);
        }
        throw new Error("AI xử lý lâu hơn dự kiến. Vui lòng thử lại sau.");
      };
      const predictWithQueue = async () => {
        try {
          const response = await axios.post(`${API_URL}/predict/jobs`, formData, getPredictionHeaders());
          const payload = response.data || {};
          if (payload.class || payload.error || Object.prototype.hasOwnProperty.call(payload, "confidence")) return payload;
          if (!payload.job_id) return postDirectPrediction();
          setToastTone("info");
          setToast("Đã đưa ảnh vào hàng chờ AI");
          return pollQueuedPrediction(payload.job_id);
        } catch (error) {
          if (queueFull(error)) throw new Error("Hệ thống AI đang bận, vui lòng thử lại sau");
          if (queueUnsupported(error)) return postDirectPrediction();
          throw error;
        }
      };

      await checkBackendHealth();
      const prediction = await predictWithQueue();
      const className = typeof prediction.class === "string" ? prediction.class.trim() : "";
      if (prediction.error) {
        setResult(null);
        setToastTone("danger");
        setToast(prediction.error);
        return;
      }
      if (!className) {
        setResult(null);
        setToastTone("danger");
        setToast("Máy chủ AI trả về kết quả không hợp lệ");
        return;
      }
      const confidence = Number(prediction.confidence);
      if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
        setResult(null);
        setToastTone("danger");
        setToast("Máy chủ AI trả về kết quả không hợp lệ");
        return;
      }
      const imageUpload = await uploadPredictionImage(blob);
      const imageMeta = imageUpload.data || {};
      const record = await savePredictionRecord({
        class: className,
        confidence,
        source: sourceType,
        timestamp: new Date().toISOString(),
        status: "pending",
        binId: qrBinId || undefined,
        imageName: blob.name || "capture.jpg",
        imageUrl: imageMeta.imageUrl,
        thumbnailUrl: imageMeta.thumbnailUrl,
      });
      setResult({ ...record.data, modelVersion: prediction.modelVersion, inferenceId: prediction.inferenceId });
      setToastTone("success");
      setToast(imageUpload.error ? "Đã lưu lượt kiểm thử, nhưng chưa lưu được ảnh xem trước." : "Đã lưu lượt kiểm thử AI vào hệ thống.");
    } catch (error) {
      setResult(null);
      setToastTone("danger");
      if (isAuthError(error)) {
        setToast("Phiên đăng nhập đã hết hạn hoặc không có quyền. Hãy đăng nhập lại.");
      } else if (isPayloadError(error)) {
        setToast("Ảnh quá lớn hoặc không đọc được. Hãy chọn ảnh khác.");
      } else {
        const message = error?.message || "";
        const naturalMessages = ["máy chủ AI", "Hệ thống AI", "AI xử lý", "Model", "Prediction failed", "Image processing failed"];
        setToast(naturalMessages.some(item => message.includes(item)) ? message : BACKEND_HEALTH_MESSAGE);
      }
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = event => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    setResult(null);
    if (!isImageUpload(selected)) {
      setFile(null);
      setPreview("");
      setToastTone("danger");
      setToast("Chỉ chọn tệp ảnh để kiểm thử AI");
      event.target.value = "";
      return;
    }
    setFile(selected);
    setPreview(URL.createObjectURL(selected));
    setToast("");
  };

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setToastTone("danger");
      setToast("Trình duyệt không hỗ trợ camera");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      if (!mountedRef.current) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCameraOn(true);
      setToast("");
    } catch {
      streamRef.current = null;
      setCameraOn(false);
      setToastTone("danger");
      setToast("Không mở được camera. Kiểm tra quyền camera hoặc thiết bị.");
    }
  };

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setCameraOn(false);
  };

  const showCaptureError = () => {
    setToastTone("danger");
    setToast("Không chụp được ảnh từ camera");
  };

  const captureCamera = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      showCaptureError();
      return;
    }
    const context = canvas.getContext("2d");
    if (!context) {
      showCaptureError();
      return;
    }
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    try {
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
    } catch {
      showCaptureError();
      return;
    }
    canvas.toBlob(blob => {
      if (!blob) {
        showCaptureError();
        return;
      }
      runPrediction(new File([blob], "camera-capture.jpg", { type: "image/jpeg" }), "camera");
    }, "image/jpeg");
  };

  const binGroup = result ? getBinGroup(result.class) : null;
  const isLow = result ? result.confidence < threshold : false;

  return (
    <div className="eg-page">
      <div className="eg-page-title">
        <div>
          <h1>Kiểm thử AI</h1>
          <p>Thử model đang chạy bằng ảnh có sẵn hoặc camera. Mỗi lần thử được lưu thành một lượt quét chờ duyệt.</p>
        </div>
      </div>

      {qrBinId && (
        <section className="eg-card eg-ai-bin-card" aria-label="Trạm QR đang quét">
          <div>
            <span className="eg-cell-sub">Đang quét cho trạm</span>
            <h2>{selectedBin?.name || qrBinId}</h2>
            <p>{selectedBin?.location || "Chưa tìm thấy thông tin trạm trong dữ liệu thùng."}</p>
          </div>
          {selectedBin && <StatusBadge group={selectedBin.binGroup}>{selectedBin.binGroup}</StatusBadge>}
        </section>
      )}

      <div className="eg-two-col">
        <section className="eg-card eg-ai-source">
          <h2>Ảnh có sẵn</h2>
          <label className={`eg-dropzone eg-ai-stage${preview ? " has-image" : ""}`}>
            {preview && <img src={preview} alt="Ảnh kiểm thử" />}
            <span className="eg-ai-stage-hint">
              <CloudArrowUp size={28} weight="light" aria-hidden="true" />
              <strong>{preview ? "Đổi ảnh kiểm thử" : "Chọn ảnh kiểm thử"}</strong>
              <span>{file?.name || "Bấm để chọn hoặc kéo ảnh vào đây"}</span>
            </span>
            <input type="file" accept="image/*" aria-label="Chọn ảnh kiểm thử" onChange={handleFileChange} />
          </label>
          <div className="eg-form-actions">
            <button
              type="button"
              className="eg-primary-btn"
              onClick={() => file && runPrediction(file, "upload")}
              disabled={!file || loading}
            >
              {loading ? "Đang nhận diện..." : "Nhận diện thử"}
            </button>
          </div>
        </section>

        <section className="eg-card eg-ai-source">
          <h2>Camera</h2>
          <div className="eg-ai-stage eg-ai-camera">
            <video ref={videoRef} autoPlay muted playsInline hidden={!cameraOn} />
            {!cameraOn && (
              <span className="eg-ai-stage-hint">
                <Camera size={28} weight="light" aria-hidden="true" />
                <strong>Camera đang tắt</strong>
                <span>Trình duyệt sẽ hỏi quyền ở lần mở đầu tiên</span>
              </span>
            )}
          </div>
          <canvas ref={canvasRef} hidden />
          <div className="eg-form-actions">
            <button type="button" className="eg-secondary-btn" onClick={cameraOn ? stopCamera : startCamera}>
              {cameraOn ? "Tắt camera" : "Mở camera"}
            </button>
            <button type="button" className="eg-primary-btn" onClick={captureCamera} disabled={!cameraOn || loading}>
              Chụp kiểm thử
            </button>
          </div>
        </section>
      </div>

      {result && (
        <section className="eg-card eg-result-card" aria-label="Kết quả nhận diện">
          <div className="eg-result-header">
            <h2 className="eg-result-title">{getWasteLabel(result.class)}</h2>
            <div className="eg-result-badges">
              <StatusBadge group={binGroup}>{binGroup}</StatusBadge>
              <StatusBadge status={result.status} />
            </div>
          </div>

          <div className="eg-confidence-block">
            <div className="eg-confidence-row">
              <span className={`eg-confidence-value${isLow ? " is-low" : ""}`}>
                {formatPercent(result.confidence)}
              </span>
              <div className="eg-confidence-track">
                <div className="eg-confidence-labels">
                  <span>Mức tin cậy</span>
                  <span>Ngưỡng {formatPercent(threshold)}</span>
                </div>
                <div className={`eg-progress${isLow ? " is-warning" : ""}`} style={{ "--threshold": formatPercent(threshold) }}>
                  <span style={{ width: formatPercent(result.confidence) }} />
                </div>
              </div>
            </div>
            {isLow && (
              <p className="eg-inline-error">Mức tin cậy thấp hơn ngưỡng. Nên duyệt lại thủ công tại mục Lượt quét.</p>
            )}
          </div>

          <div className="eg-result-next">
            Lượt quét đã lưu, chờ duyệt tại mục Lượt quét.
            {result.modelVersion && (
              <span className="eg-result-meta"> · Phiên bản {result.modelVersion}</span>
            )}
          </div>
        </section>
      )}

      <Toast message={toast} tone={toastTone} onClose={() => setToast("")} />
    </div>
  );
}
