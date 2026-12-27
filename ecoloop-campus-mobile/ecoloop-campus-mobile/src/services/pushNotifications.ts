import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function enablePushNotifications(
  request: (path: string, body: Record<string, unknown>) => Promise<unknown>,
) {
  const projectId =
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID ||
    Constants.easConfig?.projectId ||
    Constants.expoConfig?.extra?.eas?.projectId;
  if (!projectId)
    throw new Error(
      'Chưa cấu hình dự án thông báo cho bản cài đặt này. Bạn vẫn xem được thông báo trong ứng dụng.',
    );
  if (Platform.OS === 'android')
    await Notifications.setNotificationChannelAsync('ecoloop', {
      name: 'Eco-loop Campus',
      importance: Notifications.AndroidImportance.DEFAULT,
    });
  let permission = await Notifications.getPermissionsAsync();
  if (permission.status !== 'granted')
    permission = await Notifications.requestPermissionsAsync();
  if (permission.status !== 'granted')
    throw new Error('Hãy cho phép thông báo trong cài đặt của thiết bị.');
  const token = await Notifications.getExpoPushTokenAsync({ projectId });
  await request('/push-devices', { token: token.data });
}
