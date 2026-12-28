import type { UserProfile } from '../types';

/** Cạnh dài nhất (px) của ảnh gửi lên; máy chủ lưu 512 px nên lớn hơn chỉ tốn dữ liệu. */
export const AVATAR_MAX_PX = 720;

/**
 * Trả về true khi người dùng đang dùng ảnh tự tải lên (không phải ảnh mẫu có sẵn).
 * "Ảnh của chính mình" = avatar_key rỗng VÀ avatar_url trỏ vào /uploads/profile-photos/.
 */
export function isOwnAvatarPhoto(user: Pick<UserProfile, 'avatarKey' | 'avatarUrl'>): boolean {
  if (user.avatarKey) return false;
  return (user.avatarUrl ?? '').includes('/uploads/profile-photos/');
}

/** Bước thu nhỏ cho ảnh vừa chọn; rỗng khi ảnh đã đủ nhỏ, vì phóng to chỉ làm mờ ảnh. */
export function avatarResizeActions(
  width: number,
  height: number
): Array<{ resize: { width: number } | { height: number } }> {
  if (Math.max(width, height) <= AVATAR_MAX_PX) return [];
  return [{ resize: width > height ? { width: AVATAR_MAX_PX } : { height: AVATAR_MAX_PX } }];
}
