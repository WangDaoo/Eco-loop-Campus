import AsyncStorage from '@react-native-async-storage/async-storage';

export const TOKEN_KEY = 'ecoloop_backend_token';

/** Phiên đăng nhập đang lưu trên máy, cho các dịch vụ gọi máy chủ mà không đi qua mobile store. */
export async function readSessionToken() {
  return (await AsyncStorage.getItem(TOKEN_KEY)) ?? '';
}
