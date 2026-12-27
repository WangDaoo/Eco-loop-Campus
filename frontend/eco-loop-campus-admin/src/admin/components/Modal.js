import { X } from "@phosphor-icons/react";
import { useEffect, useRef } from "react";

const FOCUSABLE = "a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

export default function Modal({ open, title, children, onClose }) {
  const dialogRef = useRef(null);

  useEffect(() => {
    if (!open || !onClose) return undefined;
    const handleKeyDown = event => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose, open]);

  useEffect(() => {
    if (!open) return undefined;
    const previousFocus = document.activeElement;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialogRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  // Giữ phím Tab trong hộp thoại khi hộp thoại đang mở.
  const trapFocus = event => {
    if (event.key !== "Tab") return;
    const focusable = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE));
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && (document.activeElement === first || document.activeElement === dialogRef.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="eg-modal-backdrop" role="presentation" onClick={onClose}>
      <section className="eg-modal" ref={dialogRef} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} onKeyDown={trapFocus} onClick={event => event.stopPropagation()}>
        <header className="eg-modal-head">
          <h2>{title}</h2>
          <button type="button" className="eg-icon-btn" onClick={onClose} aria-label="Đóng modal"><X size={18} aria-hidden="true" /></button>
        </header>
        <div className="eg-modal-body">{children}</div>
      </section>
    </div>
  );
}
