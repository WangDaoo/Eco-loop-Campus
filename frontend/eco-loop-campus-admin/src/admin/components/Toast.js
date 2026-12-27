import { CheckCircle, WarningCircle, X } from "@phosphor-icons/react";

export default function Toast({ message, tone = "success", onClose }) {
  if (!message) return null;
  const normalizedTone = String(tone || "success").trim().toLowerCase();
  const safeTone = normalizedTone === "danger" ? "danger" : "success";
  const Icon = safeTone === "danger" ? WarningCircle : CheckCircle;

  return (
    <div className={`eg-toast tone-${safeTone}`} role="status">
      <Icon size={20} weight="fill" aria-hidden="true" />
      <span>{message}</span>
      {onClose && <button type="button" onClick={onClose} aria-label="Đóng thông báo"><X size={16} aria-hidden="true" /></button>}
    </div>
  );
}
