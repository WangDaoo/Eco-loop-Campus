import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppContext } from '../context/AppContext';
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

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

const supportEmail = 'ecoloopcampus@hyute.edu.vn';
const hasGreenStudentBadge = (user: any) => Boolean(user?.hasGreenStudentBadge || user?.badges?.includes?.('green_student'));

export default function ProfileScreen({ navigation }: any) {
  const { currentUser: user, signOut, users, faculties, avatarOptions, updateAvatar, updatePassword } = useAppContext();
  const { showToast } = useToast();

  // Trạng thái Sheet chọn ảnh đại diện
  const [avatarSheetVisible, setAvatarSheetVisible] = useState(false);
  const [avatarSaving, setAvatarSaving] = useState(false);
  const [avatarError, setAvatarError] = useState('');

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
          <UserAvatar avatarKey={user.avatarKey} avatarUrl={user.avatarUrl} avatarOptions={avatarOptions} size={72} />
          <View style={styles.editOverlay}>
            <Ionicons name="pencil" size={12} color={colors.onForest} />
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
            <ListRow title="Mã sinh viên" trailing={<Text style={styles.fieldValue}>{user.studentCode || 'Chưa cập nhật'}</Text>} />
            <ListRow title="Khoa" trailing={<Text style={styles.fieldValue}>{facultyLabel || 'Chưa cập nhật'}</Text>} />
            <ListRow title="Số điện thoại" trailing={<Text style={styles.fieldValue}>{user.phoneNumber || 'Chưa cập nhật'}</Text>} />
          </ListGroup>
        </View>
      ) : null}

      {/* Hoạt động */}
      <View style={styles.section}>
        <SectionHeader title="Hoạt động" />
        <ListGroup>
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
        <ListGroup>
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
        onClose={() => { setAvatarSheetVisible(false); setAvatarError(''); }}
        title="Chọn ảnh đại diện"
      >
        {avatarError ? <Notice tone="danger" title="Không đổi được ảnh" message={avatarError} /> : null}
        <View style={styles.avatarGrid}>
          {avatarOptions.map(option => {
            const selected = option.key === (user.avatarKey || avatarOptions[0]?.key);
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
            <ActivityIndicator size="small" color={colors.forest600} />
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
          onChangeText={setCurrentPassword}
          error={currentPasswordError || undefined}
          autoComplete="current-password"
          textContentType="password"
        />
        <TextField
          label="Mật khẩu mới"
          password
          value={newPassword}
          onChangeText={setNewPassword}
          error={newPasswordError || undefined}
          helper="Ít nhất 6 ký tự, không dùng lại mật khẩu cũ."
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <TextField
          label="Xác nhận mật khẩu"
          password
          value={confirmPassword}
          onChangeText={setConfirmPassword}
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
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: colors.forest600,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: colors.canvas,
  },
  identityText: { flex: 1, minWidth: 0, gap: 4 },
  nameRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  summaryTitle: { ...typeScale.heading, fontWeight: '600', color: colors.ink },
  summaryMeta: { ...typeScale.caption, color: colors.ink3 },
  pointsRow: { flexDirection: 'row', alignItems: 'baseline', gap: 4 },
  summaryPoints: { fontSize: 22, lineHeight: 30, fontWeight: '700', color: colors.forest600 },
  summaryPointsUnit: { ...typeScale.label, color: colors.ink3 },
  section: { gap: 10 },
  fieldValue: { textAlign: 'right', ...typeScale.caption, fontWeight: '600', color: colors.ink },
  logoutButton: {
    alignSelf: 'stretch',
    minHeight: TOUCH_TARGET,
    borderRadius: radius.sm,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.dangerLine,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  logoutButtonPressed: {
    backgroundColor: colors.dangerSoft,
    opacity: 0.86,
  },
  logoutButtonText: { ...typeScale.label, fontWeight: '600', color: colors.danger },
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
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.surfaceSunken,
    padding: 10,
  },
  avatarOptionSelected: {
    borderColor: colors.forest500,
    borderWidth: 2,
    backgroundColor: colors.forest100,
  },
  avatarOptionPressed: { opacity: 0.86 },
  avatarOptionLabel: { ...typeScale.tiny, color: colors.ink, textAlign: 'center' },
  savingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  savingText: { ...typeScale.caption, color: colors.ink3 },
});
