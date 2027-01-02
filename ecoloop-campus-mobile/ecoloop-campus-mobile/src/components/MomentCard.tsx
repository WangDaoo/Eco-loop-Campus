import React, { memo, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { describeMomentAuthor, Moment, momentFrameRatio, momentStatusNote, momentTimeLabel } from '../services/moments';
import { colors, radius, TOUCH_TARGET } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { IconButton } from './AppButton';
import { Text } from './AppText';
import { Card } from './Card';
import { Icon } from './Icon';
import { Notice } from './Notice';
import { UserAvatar } from './UserAvatar';

type Props = {
  moment: Moment;
  onLike: (moment: Moment) => void;
  onOptions: (moment: Moment) => void;
};

/** Một bài trong bảng tin. Chỉ vẽ lại khi chính bài đó đổi, để cuộn nhẹ trên máy yếu. */
export const MomentCard = memo(function MomentCard({ moment, onLike, onOptions }: Props) {
  const { author, caption, createdAt, likeCount, liked, status } = moment;
  const note = momentStatusNote(moment);

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <UserAvatar avatarUrl={author.avatarUrl} size={42} />
        <View style={styles.headText}>
          <Text style={typeScale.bodyStrong} numberOfLines={1}>{author.name}</Text>
          <Text style={styles.meta} numberOfLines={1}>{describeMomentAuthor(author)}</Text>
          <Text style={styles.meta}>{momentTimeLabel(createdAt)}</Text>
        </View>
        <IconButton icon="ellipsis-horizontal" label={`Tuỳ chọn cho bài của ${author.name}`} onPress={() => onOptions(moment)} />
      </View>

      {note ? <Notice tone="warning" title={note.title} message={note.message} /> : null}
      <MomentPhoto moment={moment} />
      {caption ? <Text style={typeScale.body}>{caption}</Text> : null}

      {status === 'published' ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Thích bài của ${author.name}, ${likeCount} lượt thích`}
          accessibilityState={{ selected: liked }}
          onPress={() => onLike(moment)}
          style={({ pressed }) => [styles.like, pressed && styles.likePressed]}
        >
          <Icon name={liked ? 'heart' : 'heart-outline'} size={23} color={colors.actionText} />
          <Text style={styles.likeCount}>{likeCount ? likeCount.toLocaleString('vi-VN') : 'Thích'}</Text>
        </Pressable>
      ) : null}
    </Card>
  );
});

function MomentPhoto({ moment }: { moment: Moment }) {
  const { author, imageHeight, imageUrl, imageWidth } = moment;
  // Nhớ đúng bản dữ liệu bị lỗi ảnh: kéo xuống làm mới cho bản mới nên ảnh tự tải lại, không phải chạm từng ảnh.
  const [failedMoment, setFailedMoment] = useState<Moment | null>(null);
  const failed = failedMoment === moment;
  const [whole, setWhole] = useState(false);
  const frame = momentFrameRatio(imageWidth, imageHeight);
  const real = imageWidth && imageHeight ? imageWidth / imageHeight : frame;
  // Ảnh quá cao hoặc quá dài bị cắt bớt trong khung; chạm vào để xem hết.
  const cropped = Math.abs(real - frame) > 0.01;

  if (!imageUrl || failed) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Ảnh chưa tải được. Chạm để tải lại."
        disabled={!imageUrl}
        onPress={() => setFailedMoment(null)}
        style={[styles.photo, styles.photoFailed, { aspectRatio: frame }]}
      >
        <Icon name="image-outline" size={28} color={colors.brand} />
        <Text style={styles.photoFailedText}>{imageUrl ? 'Ảnh chưa tải được. Chạm để tải lại.' : 'Ảnh không còn nữa.'}</Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole={cropped ? 'button' : 'image'}
      accessibilityLabel={`Ảnh của ${author.name}`}
      accessibilityHint={cropped ? (whole ? 'Thu gọn ảnh' : 'Xem cả ảnh') : undefined}
      disabled={!cropped}
      onPress={() => setWhole(value => !value)}
    >
      <Image
        source={{ uri: imageUrl }}
        // Android giải mã ảnh đúng cỡ khung, đỡ tốn bộ nhớ khi cuộn nhiều bài.
        resizeMethod="resize"
        resizeMode="cover"
        onError={() => setFailedMoment(moment)}
        style={[styles.photo, { aspectRatio: whole ? real : frame }]}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headText: { flex: 1, minWidth: 0 },
  meta: { ...typeScale.caption, color: colors.ink3 },
  photo: { width: '100%', borderRadius: radius.sm, backgroundColor: colors.skySoft },
  photoFailed: { alignItems: 'center', justifyContent: 'center', gap: 8, padding: 16 },
  photoFailedText: { ...typeScale.caption, color: colors.ink2, textAlign: 'center' },
  like: {
    alignSelf: 'flex-start',
    minHeight: TOUCH_TARGET,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    // Vùng chạm đủ rộng nhưng trái tim vẫn thẳng mép với ảnh.
    marginLeft: -8,
    marginVertical: -6,
    paddingHorizontal: 8,
    borderRadius: radius.pill,
  },
  likePressed: { backgroundColor: colors.actionSoft },
  likeCount: { ...typeScale.label, fontWeight: '600', color: colors.actionText, fontVariant: ['tabular-nums'] },
});
