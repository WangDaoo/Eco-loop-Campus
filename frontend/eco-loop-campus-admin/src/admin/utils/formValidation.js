/**
 * Trả về thông báo lỗi tiếng Việt cho trường form không hợp lệ.
 * Chỉ dùng khi trang chưa đặt customValidity.
 */
export function getVietnameseValidityMessage(el) {
  const v = el.validity;
  if (!v || v.valid) return "";
  const type = (el.type || "").toLowerCase();
  const tag = (el.tagName || "").toLowerCase();
  if (v.valueMissing) {
    if (tag === "select") return "Hãy chọn một mục.";
    if (type === "file") return "Hãy chọn tệp.";
    if (type === "checkbox" || type === "radio") return "Hãy đánh dấu vào ô này.";
    return "Hãy điền vào trường này.";
  }
  if (v.typeMismatch) {
    if (type === "email") return "Hãy nhập địa chỉ email hợp lệ.";
    if (type === "url") return "Hãy nhập URL hợp lệ.";
    return "Giá trị không hợp lệ.";
  }
  if (v.rangeUnderflow) return `Hãy nhập giá trị từ ${el.min} trở lên.`;
  if (v.rangeOverflow) return `Hãy nhập giá trị đến ${el.max}.`;
  if (v.tooShort) return `Hãy nhập ít nhất ${el.minLength} ký tự.`;
  if (v.tooLong) return `Hãy nhập tối đa ${el.maxLength} ký tự.`;
  if (v.stepMismatch) return `Hãy nhập bội số của ${el.step}.`;
  if (v.patternMismatch) return el.title || "Giá trị không khớp định dạng yêu cầu.";
  return "";
}

const VI_MARKER = "viCustomValidity";

/**
 * Gắn listener cấp document để hiển thị thông báo lỗi tiếng Việt
 * thay cho thông báo mặc định của trình duyệt.
 * Trả về hàm cleanup để gỡ listener khi cần.
 */
export function installVietnameseValidation() {
  const handleInvalid = event => {
    const el = event.target;
    if (!el || typeof el.setCustomValidity !== "function") return;
    // Nếu trang đã đặt customValidity, không ghi đè.
    if (el.validity && el.validity.customError) return;
    const msg = getVietnameseValidityMessage(el);
    if (msg) {
      el.setCustomValidity(msg);
      el.dataset[VI_MARKER] = "1";
    }
  };

  const handleChange = event => {
    const el = event.target;
    if (!el || typeof el.setCustomValidity !== "function") return;
    if (el.dataset && el.dataset[VI_MARKER]) {
      el.setCustomValidity("");
      delete el.dataset[VI_MARKER];
    }
  };

  // Ô có thể được điền lại bằng mã (ví dụ bấm "Sửa" một dòng), không phát sự kiện input.
  // Xóa lời nhắc cũ trước mỗi lần gửi để trình duyệt kiểm tra lại từ đầu.
  const handleSubmitClick = event => {
    const button = event.target?.closest?.("button, input[type='submit']");
    if (!button?.form || button.type !== "submit") return;
    Array.from(button.form.elements).forEach(el => {
      if (!el.dataset?.[VI_MARKER]) return;
      el.setCustomValidity("");
      delete el.dataset[VI_MARKER];
    });
  };

  document.addEventListener("click", handleSubmitClick, true);
  document.addEventListener("invalid", handleInvalid, true);
  document.addEventListener("input", handleChange, true);
  document.addEventListener("change", handleChange, true);

  return () => {
    document.removeEventListener("click", handleSubmitClick, true);
    document.removeEventListener("invalid", handleInvalid, true);
    document.removeEventListener("input", handleChange, true);
    document.removeEventListener("change", handleChange, true);
  };
}
