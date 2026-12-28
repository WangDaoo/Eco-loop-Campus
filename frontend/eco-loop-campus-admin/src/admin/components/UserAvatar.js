import { useState } from "react";

// Lấy hai chữ cái đầu từ họ tên để hiển thị khi không có ảnh.
function nameInitials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

// Màu nền từ chuỗi ký tự, dùng palette cố định để ổn định qua các lần render.
const PALETTE = ["#4f8a5b", "#3a7bbf", "#b06030", "#7a56b0", "#2c8c8c", "#b04070"];
function initialsColor(text) {
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) | 0;
  return PALETTE[Math.abs(hash) % PALETTE.length];
}

/**
 * Ảnh đại diện nhỏ trong bảng người dùng.
 * Hiện ảnh nếu có url; nếu không (hoặc lỗi tải), hiện chữ viết tắt tên.
 * size: px, mặc định 32.
 */
export default function UserAvatar({ name, url, size = 32, className = "", onClick, title }) {
  // Nhớ đúng địa chỉ bị lỗi, để ảnh mới của cùng người vẫn được thử tải.
  const [failedUrl, setFailedUrl] = useState("");
  const initials = nameInitials(name);
  const bg = initialsColor(String(name || ""));
  const style = { width: size, height: size };

  const baseClass = `eg-user-avatar${className ? ` ${className}` : ""}`;

  if (url && failedUrl !== url) {
    return (
      <img
        className={baseClass}
        src={url}
        alt={name || "Ảnh đại diện"}
        title={title || name}
        style={style}
        onError={() => setFailedUrl(url)}
        onClick={onClick}
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        onKeyDown={onClick ? (e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }) : undefined}
        aria-label={onClick ? `Xem ảnh của ${name}` : undefined}
      />
    );
  }

  return (
    <span
      className={baseClass}
      style={{ ...style, background: bg, color: "#fff", fontSize: Math.round(size * 0.38) }}
      title={title || name}
      aria-hidden={onClick ? undefined : "true"}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } }) : undefined}
      aria-label={onClick ? `Xem ảnh của ${name}` : undefined}
    >
      {initials}
    </span>
  );
}
