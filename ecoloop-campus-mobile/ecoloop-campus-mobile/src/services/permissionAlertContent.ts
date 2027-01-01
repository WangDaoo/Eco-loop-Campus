export type PermissionKind = 'camera' | 'library';

const TITLES: Record<PermissionKind, string> = { camera: 'Cần quyền camera', library: 'Cần quyền ảnh' };
const NAMES: Record<PermissionKind, string> = { camera: 'quyền camera', library: 'quyền thư viện ảnh' };

/**
 * iOS chỉ hỏi quyền một lần; Android ngừng hỏi sau vài lần từ chối.
 * Từ lúc đó xin lại quyền không hiện gì cả, nên phải chỉ người dùng sang Cài đặt.
 */
export function permissionAlertContent(kind: PermissionKind, purpose: string, canAskAgain: boolean) {
  return {
    title: TITLES[kind],
    message: canAskAgain
      ? `Hãy cấp ${NAMES[kind]} để ${purpose}.`
      : `Hãy vào Cài đặt điện thoại và cấp ${NAMES[kind]} cho ứng dụng để ${purpose}.`,
    offerSettings: !canAskAgain,
  };
}
