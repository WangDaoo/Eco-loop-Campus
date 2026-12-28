import React, { useRef, useState } from 'react';
import { TextInput as NativeTextInput } from 'react-native';
import { AppButton } from '../components/AppButton';
import { Text } from '../components/AppText';
import { Notice } from '../components/Notice';
import { Screen } from '../components/Screen';
import { SelectField } from '../components/SelectField';
import { TextField } from '../components/TextField';
import { useAppContext } from '../context/AppContext';
import { accountFieldError, accountServerError, type AccountFieldErrors } from '../services/accountForm';
import { resolveFacultyDisplayName } from '../services/facultyPresentation';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';

type ProfileField = 'studentCode' | 'facultyCode' | 'phoneNumber';

export default function CompleteProfileScreen() {
  const { currentUser, faculties, completeProfile, signOut, isLoading } = useAppContext();

  // Điền trước các giá trị đã có để tránh nhập lại thừa.
  const [studentCode, setStudentCode] = useState(currentUser.studentCode ?? '');
  const [facultyCode, setFacultyCode] = useState(currentUser.facultyCode ?? '');
  const [phoneNumber, setPhoneNumber] = useState(currentUser.phoneNumber ?? '');

  const [errors, setErrors] = useState<AccountFieldErrors>({});
  const [liveValidate, setLiveValidate] = useState<Partial<Record<ProfileField, true>>>({});
  const [submitted, setSubmitted] = useState(false);
  const [serverError, setServerError] = useState('');

  const studentCodeRef = useRef<NativeTextInput>(null);
  const phoneRef = useRef<NativeTextInput>(null);

  const facultyOptions = faculties.map(faculty => ({
    id: faculty.code,
    label: resolveFacultyDisplayName(
      { role: 'student', facultyCode: faculty.code, facultyName: faculty.name, group: '' },
      faculties,
    ),
  }));

  // Chỉ hiện các ô còn thiếu.
  const needsStudentCode = !currentUser.studentCode;
  const needsFaculty = !currentUser.facultyCode;
  const needsPhone = !currentUser.phoneNumber;

  const values: Record<ProfileField, string> = { studentCode, facultyCode, phoneNumber };
  const missing: Record<ProfileField, boolean> = {
    studentCode: needsStudentCode,
    facultyCode: needsFaculty,
    phoneNumber: needsPhone,
  };

  function validate(): AccountFieldErrors {
    const found: AccountFieldErrors = {};
    for (const field of Object.keys(values) as ProfileField[]) {
      const message = missing[field] ? accountFieldError(field, values[field]) : undefined;
      if (message) found[field] = message;
    }
    return found;
  }

  function recheck(field: ProfileField, value: string) {
    if (liveValidate[field] || submitted) setErrors(prev => ({ ...prev, [field]: accountFieldError(field, value) }));
  }

  function handleBlur(field: ProfileField) {
    markLive(field);
    // Giữ lỗi từ server khi người dùng chưa thay đổi giá trị; chỉ ghi đè khi có lỗi cục bộ mới.
    setErrors(prev => ({ ...prev, [field]: accountFieldError(field, values[field]) ?? prev[field] }));
  }

  function markLive(field: ProfileField) {
    setLiveValidate(prev => ({ ...prev, [field]: true }));
  }

  function fieldError(field: ProfileField): string | undefined {
    if (!submitted && !liveValidate[field]) return undefined;
    return errors[field];
  }

  const handleSubmit = async () => {
    setSubmitted(true);
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0) {
      if (e.studentCode) studentCodeRef.current?.focus();
      else if (e.phoneNumber && !e.facultyCode) phoneRef.current?.focus();
      return;
    }
    setServerError('');
    try {
      await completeProfile({
        studentCode: studentCode.trim().toUpperCase(),
        facultyCode,
        phoneNumber: phoneNumber.trim(),
      });
    } catch (error) {
      const mapped = accountServerError(error instanceof Error ? error.message : String(error));
      // Ô đã có sẵn giá trị thì không hiện trên màn này, nên lỗi của nó phải báo ở thông báo chung.
      if (mapped.field in missing && missing[mapped.field as ProfileField]) {
        setErrors(prev => ({ ...prev, [mapped.field]: mapped.text }));
      } else {
        setServerError(mapped.text);
      }
    }
  };

  return (
    <Screen
      title="Hoàn tất hồ sơ"
      scroll
      headerRight={
        <AppButton title="Đăng xuất" variant="ghost" size="sm" onPress={() => void signOut()} />
      }
    >
      <Text style={[typeScale.body, { color: colors.ink2 }]}>
        Điền thêm thông tin để bắt đầu gửi rác tái chế và tích điểm.
      </Text>

      {serverError ? (
        <Notice tone="danger" title="Không cập nhật được hồ sơ" message={serverError} />
      ) : null}

      {needsStudentCode ? (
        <TextField
          ref={studentCodeRef}
          label="Mã sinh viên"
          placeholder="2021600001"
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          textContentType="none"
          returnKeyType={needsPhone ? 'next' : 'go'}
          blurOnSubmit={false}
          onSubmitEditing={() => { if (needsPhone) phoneRef.current?.focus(); else void handleSubmit(); }}
          value={studentCode}
          onChangeText={value => {
            setStudentCode(value);
            recheck('studentCode', value);
          }}
          onBlur={() => handleBlur('studentCode')}
          error={fieldError('studentCode')}
        />
      ) : null}

      {needsFaculty ? (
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
      ) : null}

      {needsPhone ? (
        <TextField
          ref={phoneRef}
          label="Số điện thoại"
          placeholder="0901234567"
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
          returnKeyType="go"
          onSubmitEditing={() => void handleSubmit()}
          value={phoneNumber}
          onChangeText={value => {
            setPhoneNumber(value);
            recheck('phoneNumber', value);
          }}
          onBlur={() => handleBlur('phoneNumber')}
          error={fieldError('phoneNumber')}
        />
      ) : null}

      <AppButton
        title={isLoading ? 'Đang lưu…' : 'Lưu và tiếp tục'}
        loading={isLoading}
        onPress={() => void handleSubmit()}
      />
    </Screen>
  );
}
