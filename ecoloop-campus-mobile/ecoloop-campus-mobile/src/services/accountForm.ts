/**
 * Quy tắc nhập hồ sơ tài khoản, dùng chung cho màn đăng ký, hoàn tất hồ sơ và khôi phục mật khẩu.
 * Phải khớp với máy chủ: `normalize_student_code`, `normalize_phone_number`, `validate_password` trong backend/app.py.
 */
export const MIN_PASSWORD_LENGTH = 6;

export type AccountField = 'name' | 'email' | 'studentCode' | 'facultyCode' | 'phoneNumber' | 'password';
export type AccountFieldErrors = Partial<Record<AccountField, string>>;

const EMPTY_MESSAGES: Record<AccountField, string> = {
  name: 'Nhập họ và tên.',
  email: 'Nhập email trường.',
  studentCode: 'Nhập mã sinh viên.',
  facultyCode: 'Chọn khoa.',
  phoneNumber: 'Nhập số điện thoại.',
  password: 'Nhập mật khẩu.',
};

const INVALID_STUDENT_CODE = 'Mã sinh viên gồm 6–20 chữ cái không dấu và chữ số.';
const INVALID_PHONE_NUMBER = 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0.';

/** Lỗi của một ô, hoặc `undefined` khi máy chủ sẽ nhận giá trị này. Tên miền email do máy chủ quyết định. */
export function accountFieldError(field: AccountField, value: string): string | undefined {
  const text = value.trim();
  if (!text) return EMPTY_MESSAGES[field];
  if (field === 'email' && !/^\S+@\S+\.\S+$/.test(text)) return 'Email chưa đúng dạng, ví dụ ten@utehy.edu.vn.';
  if (field === 'studentCode' && !/^[A-Z0-9]{6,20}$/i.test(text)) return INVALID_STUDENT_CODE;
  if (field === 'phoneNumber' && !/^0\d{9}$/.test(text.replace(/[\s.-]/g, ''))) return INVALID_PHONE_NUMBER;
  if (field === 'password' && value.length < MIN_PASSWORD_LENGTH) {
    return `Mật khẩu cần ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`;
  }
  return undefined;
}

const SERVER_ERRORS: Record<string, { field: AccountField; text: string }> = {
  INVALID_SCHOOL_EMAIL: { field: 'email', text: 'Dùng email trường (utehy.edu.vn, hyute.edu.vn), Gmail hoặc Hotmail.' },
  'Email đã tồn tại': { field: 'email', text: 'Email này đã được dùng để đăng ký.' },
  INVALID_STUDENT_CODE: { field: 'studentCode', text: INVALID_STUDENT_CODE },
  STUDENT_CODE_EXISTS: { field: 'studentCode', text: 'Mã sinh viên này đã có tài khoản khác dùng.' },
  INVALID_FACULTY: { field: 'facultyCode', text: 'Khoa này không còn trong danh mục. Chọn lại khoa.' },
  INVALID_PHONE_NUMBER: { field: 'phoneNumber', text: INVALID_PHONE_NUMBER },
};

/** Gắn lỗi máy chủ vào đúng ô nhập; lỗi không thuộc ô nào được trả về dưới `general`. */
export function accountServerError(message: string): { field: AccountField | 'general'; text: string } {
  return SERVER_ERRORS[message.trim()] ?? { field: 'general', text: message };
}
