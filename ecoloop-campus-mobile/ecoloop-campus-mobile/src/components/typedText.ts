/** Ô nhập đang giữ chữ gì, và lần cuối app gửi xuống chữ gì. */
export type TypedText = { inField: string; sent: string; fontScale: number };

/**
 * Quyết định có gửi chữ xuống ô nhập hay không.
 * Chữ người dùng vừa gõ đã nằm trong ô nên không gửi lại; chỉ gửi khi app tự đổi chữ (xoá, điền sẵn, giới hạn số).
 * Đổi cỡ chữ hệ thống thì iOS dựng lại ô từ chữ gửi lần cuối, nên lúc đó phải gửi chữ hiện tại.
 */
export function syncTypedText(current: TypedText, value: string, fontScale: number): { send: boolean; next: TypedText } {
  const send = value !== current.inField || fontScale !== current.fontScale;
  return { send, next: send ? { inField: value, sent: value, fontScale } : current };
}
