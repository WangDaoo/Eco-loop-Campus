import { CheckCircle, Info, WarningCircle, X } from "@phosphor-icons/react";

const ICONS = { success: CheckCircle, danger: WarningCircle, info: Info };

export default function Toast({ message, tone = "success", onClose }) {
  if (!message) return null;
  const normalizedTone = String(tone || "success").trim().toLowerCase();
  const safeTone = ICONS[normalizedTone] ? normalizedTone : "success";
  const Icon = ICONS[safeTone];

  return (
    <div className={`eg-toast tone-${safeTone}`} role="status">
      <Icon size={20} weight="fill" aria-hidden="true" />
      <span>{message}</span>
      {onClose && <button type="button" onClick={onClose} aria-label="Đóng thông báo"><X size={16} aria-hidden="true" /></button>}
    </div>
  );
}
