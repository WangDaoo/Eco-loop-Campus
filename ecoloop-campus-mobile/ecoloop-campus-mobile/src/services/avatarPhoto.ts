import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { avatarResizeActions } from './avatarPhotoRules';

/** Chất lượng JPEG khi lưu ảnh đại diện. */
const AVATAR_JPEG_QUALITY = 0.85;

/**
 * Mở camera hoặc thư viện ảnh, sau đó thu nhỏ và chuyển về JPEG.
 * Trả về uri cục bộ của ảnh đã xử lý, hoặc null nếu người dùng huỷ.
 * Ném lỗi khi quyền bị từ chối hay ImagePicker gặp lỗi.
 */
export async function pickAndResizeAvatarPhoto(
  source: 'camera' | 'library'
): Promise<string | null> {
  let pickerResult: ImagePicker.ImagePickerResult;

  if (source === 'camera') {
    pickerResult = await ImagePicker.launchCameraAsync({
      cameraType: ImagePicker.CameraType.front,
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });
  } else {
    const { launchImageLibraryWithFallback } = require('./imagePickerFallback') as typeof import('./imagePickerFallback');
    pickerResult = await launchImageLibraryWithFallback({
      allowsEditing: true,
      aspect: [1, 1],
      quality: 1,
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
    });
  }

  if (pickerResult.canceled) return null;
  const asset = pickerResult.assets?.[0];
  if (!asset?.uri) return null;

  // Luôn chuyển về JPEG (điện thoại có thể trả HEIC); chỉ thu nhỏ khi ảnh lớn hơn mức cần.
  const resized = await manipulateAsync(
    asset.uri,
    avatarResizeActions(asset.width, asset.height),
    { compress: AVATAR_JPEG_QUALITY, format: SaveFormat.JPEG }
  );
  return resized.uri;
}
