import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { momentResizeActions } from './moments';

/** Đủ nét trên điện thoại mà mỗi ảnh chỉ còn vài trăm KB, để bảng tin tải nhanh bằng mạng di động. */
const MOMENT_JPEG_QUALITY = 0.82;

export type MomentPhoto = { uri: string; width: number; height: number };

export type MomentPhotoSource = 'camera' | 'library';

export async function requestMomentPhotoPermission(source: MomentPhotoSource) {
  const { granted, canAskAgain } = source === 'camera'
    ? await ImagePicker.requestCameraPermissionsAsync()
    : await ImagePicker.requestMediaLibraryPermissionsAsync();
  return { granted, canAskAgain };
}

/** Chụp hoặc chọn một ảnh, thu nhỏ rồi chuyển về JPEG. Trả về null khi người dùng huỷ. */
export async function pickMomentPhoto(source: MomentPhotoSource): Promise<MomentPhoto | null> {
  const options = { mediaTypes: ImagePicker.MediaTypeOptions.Images, quality: 1 };
  let result: ImagePicker.ImagePickerResult;
  if (source === 'camera') {
    result = await ImagePicker.launchCameraAsync(options);
  } else {
    const { launchImageLibraryWithFallback } = require('./imagePickerFallback') as typeof import('./imagePickerFallback');
    result = await launchImageLibraryWithFallback(options);
  }

  const asset = result.canceled ? undefined : result.assets?.[0];
  if (!asset?.uri) return null;

  // Luôn xuất lại thành JPEG: điện thoại có thể trả HEIC, và ảnh gốc có thể kèm vị trí chụp.
  const { uri, width, height } = await manipulateAsync(asset.uri, momentResizeActions(asset.width, asset.height), {
    compress: MOMENT_JPEG_QUALITY,
    format: SaveFormat.JPEG,
  });
  return { uri, width, height };
}
