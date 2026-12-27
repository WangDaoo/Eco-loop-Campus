import React, { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { useAppContext } from '../context/AppContext';
import { IconButton } from './AppButton';

/** Chuông thông báo. Đếm lại số chưa đọc mỗi khi người dùng quay về màn hình chứa nó. */
export function InboxButton({ onPress, onForest = false }: { onPress: () => void; onForest?: boolean }) {
  const { currentUser, dailyRequest } = useAppContext();
  const [unread, setUnread] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      dailyRequest()
        .then(response => {
          if (active) setUnread(Number(response.data?.unreadCount) || 0);
        })
        // Mất mạng thì giữ số cũ; dải báo mất kết nối ở đầu trang đã nói lý do.
        .catch(() => undefined);
      return () => {
        active = false;
      };
    }, [currentUser.id, dailyRequest])
  );

  return (
    <IconButton
      icon="notifications-outline"
      label={unread ? `Thông báo, ${unread} chưa đọc` : 'Thông báo'}
      badge={unread > 0}
      onForest={onForest}
      onPress={onPress}
    />
  );
}
