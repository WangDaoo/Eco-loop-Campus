import React, { useEffect, useRef, useState } from 'react';
import { Moment, MomentReportReason, MOMENT_REPORT_REASONS } from '../services/moments';
import type { MomentsApi } from '../services/momentsApi';
import { typeScale } from '../theme/typography';
import { AppButton } from './AppButton';
import { Text } from './AppText';
import { ListGroup, ListRow } from './List';
import { Notice } from './Notice';
import { ChipGroup } from './SegmentedControl';
import { Sheet } from './Sheet';
import { TextField } from './TextField';

type Step = 'menu' | 'report' | 'delete';
export type MomentOptionDone = 'deleted' | 'reported' | 'muted';

const REPORT_NOTE_LIMIT = 300;

/**
 * Các việc làm được với một bài. Ba bước nằm trong cùng một tấm, vì iPhone bỏ qua cửa sổ
 * được mở trong lúc cửa sổ cũ còn đang đóng.
 */
export function MomentOptionsSheet({
  moment,
  api,
  onClose,
  onDone,
}: {
  /** Bài đang chọn; null là đóng. */
  moment: Moment | null;
  api: MomentsApi;
  onClose: () => void;
  onDone: (moment: Moment, done: MomentOptionDone) => void;
}) {
  // Giữ bài vừa chọn để chữ trên tấm không biến mất trong lúc tấm đang đóng.
  const lastRef = useRef(moment);
  if (moment) lastRef.current = moment;
  const shown = lastRef.current;

  const [step, setStep] = useState<Step>('menu');
  const [reason, setReason] = useState<MomentReportReason>('inappropriate');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);

  useEffect(() => {
    if (!moment) return;
    setStep('menu');
    setReason('inappropriate');
    setNote('');
    setError('');
  }, [moment]);

  if (!shown) return null;

  const run = async (done: MomentOptionDone, work: () => Promise<void>) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      await work();
      onDone(shown, done);
    } catch (failure) {
      // Bài đã bị xoá ở nơi khác thì kết quả người dùng muốn cũng đã đạt được.
      if (done === 'deleted' && (failure as { code?: string }).code === 'MOMENT_NOT_FOUND') onDone(shown, done);
      else setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const openStep = (next: Step) => {
    setError('');
    setStep(next);
  };
  const close = () => { if (!busyRef.current) onClose(); };
  const name = shown.author.name;
  const problem = error ? <Notice tone="danger" title="Chưa làm được" message={error} /> : null;

  if (step === 'report') {
    return (
      <Sheet
        visible={Boolean(moment)}
        onClose={close}
        title="Báo cáo bài"
        subtitle={`Bài của ${name}`}
        footer={
          <>
            {problem}
            <AppButton title="Gửi báo cáo" loading={busy} onPress={() => void run('reported', () => api.report(shown.id, reason, note))} />
            <AppButton title="Quay lại" variant="ghost" size="sm" disabled={busy} onPress={() => openStep('menu')} />
          </>
        }
      >
        <Text style={typeScale.body}>Bài này có vấn đề gì?</Text>
        <ChipGroup options={MOMENT_REPORT_REASONS} value={reason} onChange={setReason} label="Lý do báo cáo" wrap />
        <TextField
          label="Nói thêm (không bắt buộc)"
          multiline
          maxLength={REPORT_NOTE_LIMIT}
          editable={!busy}
          value={note}
          onChangeText={setNote}
          helper="Người đăng không biết ai đã báo cáo."
        />
      </Sheet>
    );
  }

  if (step === 'delete') {
    return (
      <Sheet
        visible={Boolean(moment)}
        onClose={close}
        title="Xoá bài này?"
        footer={
          <>
            {problem}
            <AppButton title="Xoá bài" variant="danger" icon="trash" loading={busy} onPress={() => void run('deleted', () => api.remove(shown.id))} />
            <AppButton title="Giữ lại" variant="ghost" size="sm" disabled={busy} onPress={onClose} />
          </>
        }
      >
        <Text style={typeScale.body}>Ảnh, lời kể và lượt thích sẽ mất hẳn, không lấy lại được.</Text>
      </Sheet>
    );
  }

  return (
    <Sheet visible={Boolean(moment)} onClose={close} title={shown.mine ? 'Bài của bạn' : `Bài của ${name}`}>
      {problem}
      <ListGroup>
        {shown.mine ? (
          <ListRow title="Xoá bài" icon="trash-outline" danger chevron={false} onPress={() => openStep('delete')} />
        ) : (
          [
            <ListRow
              key="report"
              title="Báo cáo bài"
              subtitle="Quản trị viên sẽ xem lại bài này."
              icon="flag-outline"
              disabled={busy}
              onPress={() => openStep('report')}
            />,
            <ListRow
              key="mute"
              title={`Ẩn mọi bài của ${name}`}
              subtitle="Chỉ bạn không thấy nữa. Người này không được báo."
              icon="eye-off-outline"
              chevron={false}
              disabled={busy}
              onPress={() => void run('muted', () => api.setMuted(shown.author.id, true))}
            />,
          ]
        )}
      </ListGroup>
    </Sheet>
  );
}
