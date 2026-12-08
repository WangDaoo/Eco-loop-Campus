import { useEffect, useState } from "react";
import {
  downloadSystemBackup,
  requestBackend,
} from "../services/supabaseStore";

const errors = {
  POSTGRES_BACKUP_BINARY_MISSING:
    "Máy chủ chưa cài pg_dump / pg_restore. Cài công cụ PostgreSQL cùng phiên bản hoặc mới hơn database.",
  PG_DUMP_FAILED:
    "Không tạo được bản sao database. Kiểm tra công cụ PostgreSQL và quyền của tài khoản kết nối.",
  BACKUP_ALREADY_RUNNING_OR_UPLOAD_BUSY:
    "Đang có lượt tải ảnh hoặc sao lưu khác. Hãy thử lại sau.",
  BACKUP_CHECKSUM_MISMATCH:
    "Checksum không khớp. Không dùng bản này để phục hồi.",
};
export default function BackupsPage() {
  const [data, setData] = useState({ data: [], intervalHours: 0 });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    requestBackend("/api/admin/backups")
      .then((r) => {
        if (active) setData(r);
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
      const text = await action();
      setData(await requestBackend("/api/admin/backups"));
      setMessage(text || "Đã hoàn tất.");
    } catch (e) {
      setMessage(errors[e.message] || e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="eg-page eg-daily-tools">
      <h1>Sao lưu hệ thống</h1>
      <p>
        Bản sao gồm database và ảnh tải lên. Từng tệp được kiểm tra SHA-256
        trước khi phục hồi.
      </p>
      <p>
        {data.intervalHours > 0
          ? `Máy chủ đang cấu hình sao lưu mỗi ${data.intervalHours} giờ.`
          : "Chưa bật sao lưu định kỳ. Bạn có thể tạo bản sao tại đây."}
      </p>
      {data.lastError && (
        <p role="alert">
          Lần sao lưu định kỳ gần nhất gặp lỗi ·{" "}
          {errors[data.lastError] || data.lastError}
        </p>
      )}
      <p>
        Phục hồi bằng công cụ quản trị vào database trống có hậu tố _restore và
        thư mục ảnh mới. Xem hướng dẫn vận hành trong tài liệu dự án.
      </p>
      {message && <p role="status">{message}</p>}
      <button
        disabled={busy}
        type="button"
        onClick={() =>
          run(async () => {
            await requestBackend("/api/admin/backups", { method: "POST" });
            return "Đã tạo và kiểm tra bản sao.";
          })
        }
      >
        {busy ? "Đang xử lý…" : "Tạo bản sao ngay"}
      </button>
      <button disabled={busy} type="button" onClick={() => run(async () => {})}>
        Tải lại danh sách
      </button>
      {!data.data.length && <p>Chưa có bản sao.</p>}
      <ul>
        {data.data.map((b) => (
          <li key={b.name}>
            <strong>{b.name}</strong>
            <p>
              {new Date(b.createdAt).toLocaleString("vi-VN")} ·{" "}
              {(b.size / 1024 / 1024).toFixed(2)} MB
            </p>
            <button
              disabled={busy}
              type="button"
              onClick={() =>
                run(async () => {
                  const result = await requestBackend(
                    `/api/admin/backups/${encodeURIComponent(b.name)}/verify`,
                    { method: "POST" },
                  );
                  return `Checksum hợp lệ cho ${result.data.fileCount} tệp.`;
                })
              }
            >
              Kiểm tra checksum
            </button>
            <button
              disabled={busy}
              type="button"
              onClick={() =>
                run(async () => {
                  const result = await downloadSystemBackup(b.name);
                  const url = URL.createObjectURL(result.blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = b.name;
                  a.click();
                  setTimeout(() => URL.revokeObjectURL(url), 1000);
                  return "Đã tải bản sao.";
                })
              }
            >
              Tải xuống
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
