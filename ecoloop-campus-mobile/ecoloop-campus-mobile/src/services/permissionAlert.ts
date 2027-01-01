import { Alert, Linking } from 'react-native';
import { permissionAlertContent, type PermissionKind } from './permissionAlertContent';

/** Báo thiếu quyền. Khi hệ điều hành không hỏi lại nữa, hộp thoại có thêm nút mở Cài đặt. */
export function showPermissionAlert(kind: PermissionKind, purpose: string, canAskAgain: boolean) {
  const { title, message, offerSettings } = permissionAlertContent(kind, purpose, canAskAgain);
  if (!offerSettings) {
    Alert.alert(title, message);
    return;
  }
  Alert.alert(title, message, [
    { text: 'Để sau', style: 'cancel' },
    { text: 'Mở cài đặt', onPress: () => void Linking.openSettings() },
  ]);
}
