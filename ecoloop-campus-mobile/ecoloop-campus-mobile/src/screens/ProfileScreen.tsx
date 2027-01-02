import React, { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useAppContext } from '../context/AppContext';
import { Icon } from '../components/Icon';
import { Screen } from '../components/Screen';
import { UserAvatar, resolveAvatarOption } from '../components/UserAvatar';
import { getUserLeaderboardRank } from '../services/leaderboard';
import { resolveFacultyDisplayName } from '../services/facultyPresentation';
import { Badge } from '../components/Badge';
import { SectionHeader } from '../components/Card';
import { ListGroup, ListRow } from '../components/List';
import { Notice } from '../components/Notice';
import { Sheet } from '../components/Sheet';
import { AppButton } from '../components/AppButton';
import { TextField } from '../components/TextField';
import { Text } from '../components/AppText';
import { useToast } from '../components/Toast';
import { colors, radius, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { pickAndResizeAvatarPhoto } from '../services/avatarPhoto';
import { isOwnAvatarPhoto } from '../services/avatarPhotoRules';

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const supportEmail = 'ecoloopcampus@hyute.edu.vn';
const hasGreenStudentBadge = (user: any) => Boolean(user?.hasGreenStudentBadge || user?.badges?.includes?.('green_student'));

export default function ProfileScreen({ navigation }: any) {
  const { currentUser: user, signOut, users, faculties, avatarOptions, updateAvatar, uploadAvatarPhoto, deleteAvatarPhoto, updatePassword } = useAppContext();
  const { showToast } = useToast();

  // Trạng thái Sheet chọn ảnh đại diện
  const [avatarSheetVisible, setAvatarSheetVisible] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');
  // Chống bấm đúp: tham chiếu giữ cờ đang xử lý
  const avatarActionRef = useRef(false);

  // Trạng thái Sheet đổi mật khẩu — tên biến giữ nguyên để kiểm thử nguồn tham chiếu đúng
  const [passwordModalVisible, setPasswordModalVisible] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPasswordError, setCurrentPasswordError] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [passwordSaving, setPasswordSaving] = useState(false);

  const selectedAvatar = resolveAvatarOption(user.avatarKey, avatarOptions);
  const facultyLabel = resolveFacultyDisplayName(user, faculties);
  const currentRank = useMemo(() => getUserLeaderboardRank(users, user.id), [users, user.id]);

  const handleLogout = () => {
    Alert.alert('Đăng xuất', 'Bạn có chắc chắn muốn đăng xuất?', [
      { text: 'Hủy', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: () => void signOut() },
    ]);
  };

  const handleSupport = () => {
    void Linking.openURL('mailto:ecoloopcampus@hyute.edu.vn');
  };

  const handleAvatarSelect = async (avatarKey: string) => {
    if (avatarActionRef.current) return;
    avatarActionRef.current = true;
    setAvatarSaving(true);
    setAvatarError('');
    try {
      await updateAvatar(avatarKey);
      setAvatarSheetVisible(false);
      showToast('Đã cập nhật ảnh đại diện');
    } catch (error) {
      // Lỗi trước đây không được xử lý và modal giữ nguyên mà không báo gì
      setAvatarError(messageOf(error));
    } finally {
      setAvatarSaving(false);
      avatarActionRef.current = false;
    }
  };

  // Yêu cầu quyền camera hoặc thư viện, hiển thị hướng dẫn mở cài đặt khi bị từ chối hẳn.
  async function requestPermission(type: 'camera' | 'library'): Promise<boolean> {
    const result = type === 'camera'
      ? await ImagePicker.requestCameraPermissionsAsync()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (result.granted) return true;
    if (!result.canAskAgain) {
      Alert.alert(
        type === 'camera' ? 'Cần quyền camera' : 'Cần quyền ảnh',
        type === 'camera'
          ? 'Hãy vào Cài đặt điện thoại và cấp quyền camera cho ứng dụng.'
          : 'Hãy vào Cài đặt điện thoại và cấp quyền truy cập ảnh cho ứng dụng.',
        [
          { text: 'Để sau', style: 'cancel' },
          { text: 'Mở cài đặt', onPress: () => void Linking.openSettings() },
        ]
      );
    } else {
      Alert.alert(
        type === 'camera' ? 'Cần quyền camera' : 'Cần quyền ảnh',
        type === 'camera'
          ? 'Ứng dụng cần quyền camera để chụp ảnh đại diện.'
          : 'Ứng dụng cần quyền truy cập ảnh để chọn ảnh đại diện.'
      );
    }
    return false;
  }

  // Chụp ảnh hoặc chọn từ thư viện, rồi tải lên làm ảnh đại diện.
  const handlePickPhoto = async (source: 'camera' | 'library') => {
    if (avatarActionRef.current) return;
    // Đặt cờ trước khi hỏi quyền để bấm đúp không mở hai hộp thoại quyền.
    avatarActionRef.current = true;
    setAvatarSaving(true);
    setAvatarError('');
    try {
      if (!(await requestPermission(source))) return;
      const uri = await pickAndResizeAvatarPhoto(source);
      if (!uri) return; // người dùng huỷ → không báo lỗi
      await uploadAvatarPhoto(uri);
      setAvatarSheetVisible(false);
      showToast('Đã cập nhật ảnh đại diện');
    } catch (error) {
      setAvatarError(messageOf(error));
    } finally {
      setAvatarSaving(false);
      avatarActionRef.current = false;
    }
  };

  // Xóa ảnh tự tải lên.
  const handleDeletePhoto = async () => {
    if (avatarActionRef.current) return;
    avatarActionRef.current = true;
    setAvatarSaving(true);
    setAvatarError('');
    try {
      await deleteAvatarPhoto();
      setAvatarSheetVisible(false);
      showToast('Đã gỡ ảnh đại diện');
    } catch (error) {
      setAvatarError(messageOf(error));
    } finally {
      setAvatarSaving(false);
      avatarActionRef.current = false;
    }
  };

  const closePasswordSheet = () => {
    setPasswordModalVisible(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setCurrentPasswordError('');
    setNewPasswordError('');
    setConfirmPasswordError('');
    setPasswordError('');
  };

  const handlePasswordSubmit = async () => {
    const cleaned = newPassword.trim();
    setCurrentPasswordError('');
    setNewPasswordError('');
    setConfirmPasswordError('');
    setPasswordError('');

    let valid = true;
    if (!currentPassword.trim()) {
      setCurrentPasswordError('Nhập mật khẩu hiện tại trước khi đổi.');
      valid = false;
    }
    if (cleaned.length < 6) {
      setNewPasswordError('Mật khẩu mới cần có ít nhất 6 ký tự.');
      valid = false;
    }
    if (cleaned !== confirmPassword.trim()) {
      setConfirmPasswordError('Mật khẩu xác nhận chưa khớp.');
      valid = false;
    }
    if (!valid) return;

    setPasswordSaving(true);
    try {
      await updatePassword(user.email, currentPassword.trim(), cleaned);
      closePasswordSheet();
      showToast('Đã đổi mật khẩu');
    } catch (error) {
      setPasswordError(messageOf(error));
    } finally {
      setPasswordSaving(false);
    }
  };

  return (
    <Screen scroll style={styles.container}>
      {/* Khối nhận diện */}
      <View style={styles.identity}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đổi ảnh đại diện"
          onPress={() => setAvatarSheetVisible(true)}
          style={({ pressed }) => [styles.avatarWrap, pressed && styles.avatarWrapPressed]}
        >
          <UserAvatar avatarKey={user.avatarKey} avatarUrl={user.avatarUrl} avatarOptions={avatarOptions} size={84} />
          <View style={styles.editOverlay}>
            <Icon name="pencil" size={14} color={colors.onBrand} />
          </View>
        </Pressable>

        <View style={styles.identityText}>
          <View style={styles.nameRow}>
            <Text style={styles.summaryTitle}>{user.name || selectedAvatar.label}</Text>
            {hasGreenStudentBadge(user) ? <Badge label="Sinh viên xanh" tone="success" icon={false} /> : null}
          </View>
          <Text style={styles.summaryMeta}>{facultyLabel}</Text>
          <View style={styles.pointsRow} accessible accessibilityLabel={`${Number(user.points || 0).toLocaleString('vi-VN')} điểm`}>
            <Text style={styles.summaryPoints}>{Number(user.points || 0).toLocaleString('vi-VN')}</Text>
            <Text style={styles.summaryPointsUnit}>điểm</Text>
          </View>
        </View>
      </View>

      {/* Thông tin cá nhân */}
      {(user.role === 'student' || user.role === 'volunteer') ? (
        <View style={styles.section}>
          <SectionHeader title="Thông tin cá nhân" />
          <ListGroup>
            <ListRow title={user.role === 'volunteer' ? 'Mã tình nguyện viên' : 'Mã sinh viên'} trailing={<Text style={styles.fieldValue}>{user.studentCode || 'Chưa cập nhật'}</Text>} />
            <ListRow title="Khoa" trailing={<Text style={styles.fieldValue}>{facultyLabel || 'Chưa cập nhật'}</Text>} />
            <ListRow title="Số điện thoại" trailing={<Text style={styles.fieldValue}>{user.phoneNumber || 'Chưa cập nhật'}</Text>} />
          </ListGroup>
        </View>
      ) : null}

      {/* Hoạt động */}
      <View style={styles.section}>
        <SectionHeader title="Hoạt động" />
        <ListGroup variant="pills">
          <ListRow
            title="Bảng xếp hạng"
            icon="podium-outline"
            meta={currentRank ? `Hạng ${currentRank.rank}` : undefined}
            onPress={() => navigation?.navigate('Leaderboard')}
          />
          {/* Tình nguyện viên đã có tab Lịch sử riêng; chỉ sinh viên mới cần điều hướng riêng */}
          {user.role === 'student' ? (
            <ListRow
              title="Lịch sử"
              icon="time-outline"
              onPress={() => navigation?.navigate('History')}
            />
          ) : null}
          <ListRow
            title="Khoảnh khắc"
            icon="images-outline"
            onPress={() => navigation?.navigate('Moments')}
          />
          <ListRow
            title="Chiến dịch và cộng đồng"
            icon="people-outline"
            onPress={() => navigation?.navigate('Engagement')}
          />
          <ListRow
            title="Hộp thư và bản nháp"
            icon="mail-outline"
            onPress={() => navigation?.navigate('DailyTools')}
          />
        </ListGroup>
      </View>

      {/* Tài khoản */}
      <View style={styles.section}>
        <SectionHeader title="Tài khoản" />
        <ListGroup variant="pills">
          <ListRow title="Đổi ảnh đại diện" icon="image-outline" onPress={() => setAvatarSheetVisible(true)} />
          <ListRow title="Đổi mật khẩu" icon="lock-closed-outline" onPress={() => setPasswordModalVisible(true)} />
          <ListRow title="Hỗ trợ" subtitle={supportEmail} icon="help-circle-outline" onPress={handleSupport} />
          <ListRow title="Giới thiệu ứng dụng" icon="information-circle-outline" onPress={() => navigation?.navigate('About')} />
        </ListGroup>
      </View>

      {/* Đăng xuất */}
      <Pressable
        accessibilityRole="button"
        style={({ pressed }) => [styles.logoutButton, pressed && styles.logoutButtonPressed]}
        onPress={handleLogout}
      >
        <Text style={styles.logoutButtonText}>Đăng xuất</Text>
      </Pressable>

      {/* Sheet chọn ảnh đại diện */}
      <Sheet
        visible={avatarSheetVisible}
        onClose={() => { if (!avatarSaving) { setAvatarSheetVisible(false); setAvatarError(''); } }}
        title="Chọn ảnh đại diện"
      >
        {/* Hiện ảnh hiện tại để người dùng thấy kết quả */}
        <View style={styles.avatarPreviewRow}>
          <UserAvatar avatarKey={isOwnAvatarPhoto(user) ? undefined : user.avatarKey} avatarUrl={user.avatarUrl} avatarOptions={avatarOptions} size={96} />
          <View style={styles.avatarPreviewText}>
            <Text style={styles.avatarPreviewLabel}>Ảnh hiện tại</Text>
            {isOwnAvatarPhoto(user) ? (
              <Text style={styles.avatarPreviewHint}>Ảnh của bạn hiện trên bảng xếp hạng.</Text>
            ) : null}
          </View>
        </View>

        {avatarError ? <Notice tone="danger" title="Không đổi được ảnh" message={avatarError} /> : null}

        {/* Hai nút chụp / chọn ảnh của chính mình */}
        <View style={styles.photoActionsRow}>
          <AppButton
            title="Chụp ảnh"
            variant="light"
            style={styles.photoActionButton}
            onPress={() => void handlePickPhoto('camera')}
            disabled={avatarSaving}
          />
          <AppButton
            title="Chọn từ thư viện"
            variant="light"
            style={styles.photoActionButton}
            onPress={() => void handlePickPhoto('library')}
            disabled={avatarSaving}
          />
        </View>

        {/* Nút gỡ ảnh — chỉ hiện khi đang dùng ảnh tự tải lên */}
        {isOwnAvatarPhoto(user) ? (
          <AppButton
            title="Gỡ ảnh"
            variant="light"
            onPress={() => void handleDeletePhoto()}
            disabled={avatarSaving}
          />
        ) : null}

        {/* Lưới ảnh mẫu — không đánh dấu khi đang dùng ảnh riêng */}
        <View style={styles.avatarGrid}>
          {avatarOptions.map(option => {
            const selected = !isOwnAvatarPhoto(user) && option.key === user.avatarKey;
            return (
              <Pressable
                key={option.key}
                style={({ pressed }) => [styles.avatarOption, selected && styles.avatarOptionSelected, pressed && styles.avatarOptionPressed]}
                onPress={() => !avatarSaving && void handleAvatarSelect(option.key)}
                accessibilityRole="button"
                accessibilityState={{ selected, disabled: avatarSaving }}
                accessibilityLabel={`Chọn ảnh đại diện ${option.label}`}
                disabled={avatarSaving}
              >
                <UserAvatar avatarKey={option.key} avatarOptions={avatarOptions} size={64} />
                <Text style={styles.avatarOptionLabel} numberOfLines={1}>{option.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {avatarSaving ? (
          <View style={styles.savingRow}>
            <ActivityIndicator size="small" color={colors.brand} />
            <Text style={styles.savingText}>Đang lưu…</Text>
          </View>
        ) : null}
      </Sheet>

      {/* Sheet đổi mật khẩu */}
      <Sheet
        visible={passwordModalVisible}
        onClose={closePasswordSheet}
        title="Đổi mật khẩu"
        subtitle="Xác nhận mật khẩu hiện tại trước khi đặt mật khẩu mới."
        footer={
          <>
            {passwordError ? <Notice tone="danger" title="Không đổi được mật khẩu" message={passwordError} /> : null}
            <AppButton
              title={passwordSaving ? 'Đang lưu…' : 'Lưu mật khẩu'}
              loading={passwordSaving}
              onPress={() => void handlePasswordSubmit()}
            />
            <AppButton title="Hủy" variant="light" onPress={closePasswordSheet} disabled={passwordSaving} />
          </>
        }
      >
        <TextField
          label="Mật khẩu hiện tại"
          password
          value={currentPassword}
          onChangeText={value => { setCurrentPassword(value); setCurrentPasswordError(''); }}
          error={currentPasswordError || undefined}
          autoComplete="current-password"
          textContentType="password"
        />
        <TextField
          label="Mật khẩu mới"
          password
          value={newPassword}
          onChangeText={value => { setNewPassword(value); setNewPasswordError(''); }}
          error={newPasswordError || undefined}
          helper="Ít nhất 6 ký tự, không dùng lại mật khẩu cũ."
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <TextField
          label="Xác nhận mật khẩu"
          password
          value={confirmPassword}
          onChangeText={value => { setConfirmPassword(value); setConfirmPasswordError(''); }}
          error={confirmPasswordError || undefined}
          autoComplete="new-password"
          textContentType="newPassword"
        />
      </Sheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {},
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingVertical: 4,
  },
  avatarWrap: { position: 'relative' },
  avatarWrapPressed: { opacity: 0.86 },
  editOverlay: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colors.brand,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.canvas,
  },
  identityText: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  summaryTitle: { ...typeScale.heading, fontWeight: '700', color: colors.ink2 },
  summaryMeta: { ...typeScale.caption, color: colors.ink2 },
  pointsRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  summaryPoints: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.actionText },
  summaryPointsUnit: { ...typeScale.label, color: colors.ink2 },
  section: { gap: 10 },
  fieldValue: { textAlign: 'right', ...typeScale.caption, fontWeight: '600', color: colors.ink },
  logoutButton: {
    alignSelf: 'stretch',
    minHeight: TOUCH_TARGET,
    borderRadius: radius.pill,
    backgroundColor: colors.nav,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  logoutButtonPressed: {
    transform: [{ translateY: 2 }],
    opacity: 0.86,
  },
  logoutButtonText: { ...typeScale.bodyStrong, fontWeight: '700', color: colors.onAccent },
  avatarPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 4,
  },
  avatarPreviewText: { flex: 1 },
  avatarPreviewLabel: { ...typeScale.label, fontWeight: '600', color: colors.ink },
  avatarPreviewHint: { ...typeScale.caption, color: colors.ink3, marginTop: 2 },
  photoActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  photoActionButton: { flex: 1, minHeight: 48 },
  avatarGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  avatarOption: {
    width: '47%',
    minHeight: 100,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: colors.fresh,
    backgroundColor: colors.fresh,
    padding: 10,
  },
  avatarOptionSelected: {
    borderColor: colors.brand,
  },
  avatarOptionPressed: { opacity: 0.86 },
  avatarOptionLabel: { ...typeScale.tiny, color: colors.ink, textAlign: 'center' },
  savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  savingText: { ...typeScale.caption, color: colors.ink3 },
});
