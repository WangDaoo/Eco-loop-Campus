import React, { useRef, useState } from 'react';
import { TextInput as NativeTextInput, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { Notice } from '../components/Notice';
import { Screen } from '../components/Screen';
import { SegmentedControl } from '../components/SegmentedControl';
import { SelectField } from '../components/SelectField';
import { TextField } from '../components/TextField';
import { RootStackParamList, UserRole } from '../types';
import { useAppContext } from '../context/AppContext';
import { useToast } from '../components/Toast';
import { accountFieldError, accountServerError, MIN_PASSWORD_LENGTH, type AccountField, type AccountFieldErrors } from '../services/accountForm';
import { resolveFacultyDisplayName } from '../services/facultyPresentation';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';

type Props = NativeStackScreenProps<RootStackParamList, 'Register'>;

const roleOptions: ReadonlyArray<{ id: UserRole; label: string }> = [
  { id: 'student', label: 'Sinh viên' },
  { id: 'volunteer', label: 'Tình nguyện viên' },
];

type SuccessKind = 'emailConfirmation' | 'volunteerPending';

export default function RegisterScreen({ navigation, route }: Props) {
  const { signUp, isLoading, faculties } = useAppContext();
  const { showToast } = useToast();

  const [role, setRole] = useState<UserRole>(route.params?.role ?? 'student');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [facultyCode, setFacultyCode] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [password, setPassword] = useState('');

  // Lỗi theo ô — chỉ hiện sau khi đã thử gửi hoặc ô đó đã được nhập rồi xóa.
  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [liveValidate, setLiveValidate] = useState<Partial<Record<AccountField, true>>>({});
  const [generalError, setGeneralError] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [success, setSuccess] = useState<SuccessKind | null>(null);

  const nameRef = useRef<NativeTextInput>(null);
  const emailRef = useRef<NativeTextInput>(null);
  const studentCodeRef = useRef<NativeTextInput>(null);
  const phoneRef = useRef<NativeTextInput>(null);
  const passwordRef = useRef<NativeTextInput>(null);

  const facultyOptions = faculties.map(faculty => ({
    id: faculty.code,
    label: resolveFacultyDisplayName(
      { role: 'student', facultyCode: faculty.code, facultyName: faculty.name, group: '' },
      faculties,
    ),
  }));

  const values: Record<AccountField, string> = { name, email, studentCode, facultyCode, phoneNumber, password };

  function validate(): AccountFieldErrors {
    const found: AccountFieldErrors = {};
    for (const field of Object.keys(values) as AccountField[]) {
      const message = accountFieldError(field, values[field]);
      if (message) found[field] = message;
    }
    return found;
  }

  /** Ô đã báo lỗi một lần thì kiểm lại ngay khi gõ, để lỗi biến mất đúng lúc giá trị hợp lệ. */
  function recheck(field: AccountField, value: string) {
    if (liveValidate[field] || submitted) setErrors(prev => ({ ...prev, [field]: accountFieldError(field, value) }));
  }

  function handleBlur(field: AccountField) {
    markLive(field);
    // Giữ lỗi từ server khi người dùng chưa thay đổi giá trị; chỉ ghi đè khi có lỗi cục bộ mới.
    setErrors(prev => ({ ...prev, [field]: accountFieldError(field, values[field]) ?? prev[field] }));
  }

  /** Đưa con trỏ tới ô đầu tiên có lỗi. Khoa là danh sách chọn nên không nhận con trỏ. */
  function focusFirstError(found: AccountFieldErrors) {
    if (found.name) nameRef.current?.focus();
    else if (found.email) emailRef.current?.focus();
    else if (found.studentCode) studentCodeRef.current?.focus();
    else if (found.facultyCode) return;
    else if (found.phoneNumber) phoneRef.current?.focus();
    else if (found.password) passwordRef.current?.focus();
  }

  function markLive(field: AccountField) {
    setLiveValidate(prev => ({ ...prev, [field]: true }));
  }

  function fieldError(field: AccountField): string | undefined {
    if (!submitted && !liveValidate[field]) return undefined;
    return errors[field];
  }

  const handleRoleChange = (newRole: UserRole) => {
    setRole(newRole);
    setGeneralError('');
  };

  const handleSubmit = async () => {
    setSubmitted(true);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      focusFirstError(e);
      return;
    }
    setGeneralError('');
    try {
      const created = await signUp(name.trim(), email.trim(), password, role, {
        studentCode: studentCode.trim().toUpperCase(),
        facultyCode,
        phoneNumber: phoneNumber.trim(),
      });
      if ((created as any)?.requiresEmailConfirmation) {
        setSuccess('emailConfirmation');
        return;
      }
      if (role === 'volunteer') {
        setSuccess('volunteerPending');
        return;
      }
      // Tài khoản sinh viên hoạt động ngay: phiên đã mở nên App.tsx tự chuyển vào trang chủ.
      showToast('Đã tạo tài khoản. Chào mừng bạn đến với Eco-loop Campus!', 'success');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const mapped = accountServerError(message);
      if (mapped.field === 'general') {
        setGeneralError(mapped.text);
      } else {
        const found = { [mapped.field]: mapped.text };
        setErrors(prev => ({ ...prev, ...found }));
        focusFirstError(found);
      }
    }
  };

  if (success) {
    return (
      <Screen title="Tạo tài khoản" scroll>
        <Notice
          tone="success"
          title={success === 'emailConfirmation' ? 'Kiểm tra hộp thư' : 'Yêu cầu đã được gửi'}
          message={
            success === 'emailConfirmation'
              ? 'Tài khoản đã tạo. Vui lòng xác nhận email trước khi đăng nhập.'
              : 'Tài khoản tình nguyện viên sẽ dùng được sau khi admin phê duyệt.'
          }
        />
        <AppButton title="Về đăng nhập" onPress={() => navigation.navigate('Login')} />
      </Screen>
    );
  }

  return (
    <Screen
      title="Tạo tài khoản"

      scroll
      footer={
        <View>
          <AppButton
            title={isLoading ? 'Đang đăng ký…' : 'Đăng ký'}
            loading={isLoading}
            onPress={() => void handleSubmit()}
          />
          <AppButton
            title="Đã có tài khoản? Đăng nhập"
            variant="ghost"
            onPress={() => navigation.navigate('Login')}
          />
        </View>
      }
    >
      <SegmentedControl
        label="Vai trò"
        options={roleOptions}
        value={role}
        onChange={handleRoleChange}
      />
      {role === 'volunteer' ? (
        <Text style={[typeScale.caption, { color: colors.ink2 }]}>
          Tài khoản tình nguyện viên cần được admin phê duyệt trước khi sử dụng.
        </Text>
      ) : null}

      {generalError ? (
        <Notice tone="danger" title="Không tạo được tài khoản" message={generalError} />
      ) : null}

      <TextField
        ref={nameRef}
        label="Họ và tên"
        placeholder="Nguyễn Văn A"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => emailRef.current?.focus()}
        value={name}
        onChangeText={value => {
          setName(value);
          recheck('name', value);
        }}
        onBlur={() => handleBlur('name')}
        error={fieldError('name')}
      />
      <TextField
        ref={emailRef}
        label="Email trường"
        placeholder="ten@utehy.edu.vn"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => studentCodeRef.current?.focus()}
        value={email}
        onChangeText={value => {
          setEmail(value);
          recheck('email', value);
        }}
        onBlur={() => handleBlur('email')}
        error={fieldError('email')}
      />
      <TextField
        ref={studentCodeRef}
        label="Mã sinh viên"
        placeholder="2021600001"
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        textContentType="none"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => phoneRef.current?.focus()}
        value={studentCode}
        onChangeText={value => {
          setStudentCode(value);
          recheck('studentCode', value);
        }}
        onBlur={() => handleBlur('studentCode')}
        error={fieldError('studentCode')}
      />
      <SelectField
        label="Khoa"
        options={facultyOptions}
        value={facultyCode}
        onChange={code => {
          setFacultyCode(code);
          setErrors(prev => ({ ...prev, facultyCode: undefined }));
        }}
        placeholder="Chọn khoa"
        error={fieldError('facultyCode')}
        sheetTitle="Chọn khoa"
      />
      <TextField
        ref={phoneRef}
        label="Số điện thoại"
        placeholder="0901234567"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => passwordRef.current?.focus()}
        value={phoneNumber}
        onChangeText={value => {
          setPhoneNumber(value);
          recheck('phoneNumber', value);
        }}
        onBlur={() => handleBlur('phoneNumber')}
        error={fieldError('phoneNumber')}
      />
      <TextField
        ref={passwordRef}
        label="Mật khẩu"
        password
        helper={`Ít nhất ${MIN_PASSWORD_LENGTH} ký tự.`}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={() => void handleSubmit()}
        value={password}
        onChangeText={value => {
          setPassword(value);
          recheck('password', value);
        }}
        onBlur={() => handleBlur('password')}
        error={fieldError('password')}
      />
    </Screen>
  );
}
