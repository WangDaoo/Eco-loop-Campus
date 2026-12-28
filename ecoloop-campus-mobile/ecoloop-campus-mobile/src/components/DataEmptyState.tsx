import React from 'react';
import { useAppContext } from '../context/AppContext';
import type { IconName } from './AppButton';
import { EmptyState, LoadingState, type MascotName } from './Notice';

/**
 * Chỗ trống của danh sách lấy từ máy chủ. Chỉ nói "chưa có" khi đã tải xong;
 * lúc đang tải hoặc tải lỗi thì nói đúng như vậy.
 */
export function DataEmptyState(props: {
  icon: IconName;
  mascot?: MascotName;
  title: string;
  message?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const { hasLoadedData, refresh, syncError } = useAppContext();
  if (hasLoadedData) return <EmptyState {...props} />;
  if (!syncError) return <LoadingState />;
  return (
    <EmptyState
      icon="cloud-offline-outline"
      title="Chưa tải được dữ liệu"
      message="Kiểm tra kết nối mạng rồi thử lại."
      actionLabel="Thử lại"
      onAction={() => void refresh()}
    />
  );
}
