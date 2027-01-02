import React, { useRef, useState } from 'react';
import { describeMomentAuthor, MomentAuthor } from '../services/moments';
import { AppButton } from './AppButton';
import { ListGroup, ListRow } from './List';
import { Notice } from './Notice';
import { Sheet } from './Sheet';
import { UserAvatar } from './UserAvatar';

/** Những người mà người dùng đã ẩn bài, để bỏ ẩn khi đổi ý. */
export function MutedPeopleSheet({
  visible,
  people,
  onUnmute,
  onClose,
}: {
  visible: boolean;
  people: MomentAuthor[];
  onUnmute: (person: MomentAuthor) => Promise<void>;
  onClose: () => void;
}) {
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  const unmute = async (person: MomentAuthor) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusyId(person.id);
    setError('');
    try {
      await onUnmute(person);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      busyRef.current = false;
      setBusyId('');
    }
  };

  return (
    <Sheet visible={visible} onClose={onClose} title="Người bạn đã ẩn" subtitle="Họ không biết bạn đã ẩn bài của họ.">
      {error ? <Notice tone="danger" title="Chưa làm được" message={error} /> : null}
      <ListGroup>
        {people.map(person => (
          <ListRow
            key={person.id}
            title={person.name}
            subtitle={describeMomentAuthor(person)}
            leading={<UserAvatar avatarUrl={person.avatarUrl} size={40} />}
            trailing={
              <AppButton
                title="Hiện lại"
                accessibilityLabel={`Hiện lại bài của ${person.name}`}
                variant="light"
                size="sm"
                loading={busyId === person.id}
                disabled={Boolean(busyId)}
                onPress={() => void unmute(person)}
              />
            }
          />
        ))}
      </ListGroup>
    </Sheet>
  );
}
