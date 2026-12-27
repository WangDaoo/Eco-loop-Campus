import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system';
import { createOutboxQueue } from './outboxQueue';

const root = `${FileSystem.documentDirectory || ''}ecoloop-outbox/`;
export const deviceOutbox = createOutboxQueue(
  AsyncStorage,
  {
    async pin(uri, owner, id) {
      if (!FileSystem.documentDirectory)
        throw new Error('Thiết bị chưa hỗ trợ lưu ảnh bản nháp.');
      const directory = `${root}${encodeURIComponent(owner)}/`;
      await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
      const destination = `${directory}${encodeURIComponent(id)}.jpg`;
      await FileSystem.copyAsync({ from: uri, to: destination });
      return destination;
    },
    async remove(uri) {
      if (
        FileSystem.documentDirectory &&
        uri.startsWith(root) &&
        !uri.includes('..')
      )
        await FileSystem.deleteAsync(uri, { idempotent: true });
    },
  },
  () =>
    `draft-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`,
);
