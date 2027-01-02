import React, { useRef, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Moment, momentFrameRatio, MOMENT_CAPTION_LIMIT, newMomentRequestId } from '../services/moments';
import { MomentPhoto, MomentPhotoSource, pickMomentPhoto, requestMomentPhotoPermission } from '../services/momentPhoto';
import type { MomentsApi } from '../services/momentsApi';
import { showPermissionAlert } from '../services/permissionAlert';
import { colors, radius } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { AppButton } from './AppButton';
import { Text } from './AppText';
import { Icon } from './Icon';
import { Notice } from './Notice';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Tấm đăng bài. Đóng giữa chừng thì ảnh và chữ vẫn còn cho lần mở sau. */
export function MomentComposer({
  visible,
  publish,
  onClose,
  onPublished,
}: {
  visible: boolean;
  publish: MomentsApi['publish'];
  onClose: () => void;
  onPublished: (moment: Moment) => void;
}) {
  const [photo, setPhoto] = useState<MomentPhoto | null>(null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState<'photo' | 'send' | null>(null);
  const [error, setError] = useState('');
  // Khoá ngay khi chạm, trước khi màn hình kịp vẽ lại, để bấm đúp không mở hai lần hay đăng hai bài.
  const busyRef = useRef(false);
  const requestRef = useRef({ draft: '', id: '' });

  const run = async (kind: 'photo' | 'send', work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(kind);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const choosePhoto = (source: MomentPhotoSource) =>
    run('photo', async () => {
      const permission = await requestMomentPhotoPermission(source);
      if (!permission.granted) {
        showPermissionAlert(source, source === 'camera' ? 'chụp khoảnh khắc' : 'chọn ảnh', permission.canAskAgain);
        return;
      }
      try {
        const picked = await pickMomentPhoto(source);
        if (picked) setPhoto(picked);
      } catch (reason) {
        if (source === 'camera' && messageOf(reason).includes('Failed to resolve activity')) {
          throw new Error('Thiết bị chưa mở được camera. Bạn hãy chọn ảnh từ thư viện.');
        }
        throw reason;
      }
    });

  const send = () =>
    run('send', async () => {
      if (!photo) return;
      // Gửi lại đúng bản nháp cũ thì giữ mã cũ: máy chủ nhận ra và không đăng hai bài. Đã sửa nội dung thì là bài khác.
      const draft = `${photo.uri}\n${caption.trim()}`;
      if (requestRef.current.draft !== draft) requestRef.current = { draft, id: newMomentRequestId() };
      const moment = await publish({ imageUri: photo.uri, caption, clientRequestId: requestRef.current.id });
      setPhoto(null);
      setCaption('');
      onPublished(moment);
    });

  return (
    <Sheet
      visible={visible}
      onClose={() => { if (busy !== 'send') onClose(); }}
      title="Đăng khoảnh khắc"
      footer={
        <>
          {error ? <Notice tone="danger" title="Chưa xong" message={error} /> : null}
          <AppButton title={busy === 'send' ? 'Đang đăng…' : 'Đăng bài'} loading={busy === 'send'} disabled={!photo || busy === 'photo'} onPress={() => void send()} />
        </>
      }
    >
      {photo ? (
        <Image
          source={{ uri: photo.uri }}
          accessibilityLabel="Ảnh sắp đăng"
          resizeMode="contain"
          style={[styles.preview, { aspectRatio: Math.max(1, momentFrameRatio(photo.width, photo.height)) }]}
        />
      ) : (
        <View style={[styles.preview, styles.placeholder]}>
          <Icon name="image-outline" size={30} color={colors.brand} />
          <Text style={styles.placeholderText}>Chụp hoặc chọn một ảnh để đăng.</Text>
        </View>
      )}
      <View style={styles.sources}>
        <AppButton title="Chụp" icon="camera" variant="light" size="sm" style={styles.source} disabled={busy !== null} onPress={() => void choosePhoto('camera')} />
        <AppButton title="Thư viện" icon="images" variant="light" size="sm" style={styles.source} disabled={busy !== null} onPress={() => void choosePhoto('library')} />
      </View>

      <TextField
        label="Lời kể"
        placeholder="Có gì hay trong khoảnh khắc này?"
        multiline
        maxLength={MOMENT_CAPTION_LIMIT}
        editable={busy !== 'send'}
        value={caption}
        onChangeText={setCaption}
        helper={`${caption.length}/${MOMENT_CAPTION_LIMIT}`}
      />
      <Text style={styles.hint}>Mọi người trong trường sẽ thấy bài này. Hãy hỏi bạn bè trước khi đăng ảnh có mặt họ.</Text>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  preview: { width: '100%', borderRadius: radius.sm, backgroundColor: colors.skySoft },
  placeholder: { aspectRatio: 1.9, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  placeholderText: { ...typeScale.caption, color: colors.ink2, textAlign: 'center' },
  sources: { flexDirection: 'row', gap: 10 },
  source: { flex: 1 },
  hint: { ...typeScale.caption, color: colors.ink2 },
});
