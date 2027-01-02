import React, { forwardRef, useLayoutEffect, useState } from 'react';
import { TextInput, useWindowDimensions } from 'react-native';
import type { TextInputProps } from 'react-native';
import { syncTypedText } from './typedText';

/**
 * Ô nhập cho iPhone. Với `value`, React Native ghi lại cả dòng chữ vào ô sau mỗi phím; gõ nhanh thì con trỏ lệch chỗ
 * và 0912345678 có thể thành 0912345786. Ở đây chữ người dùng gõ không bị ghi lại.
 */
export const IosTextInput = forwardRef<TextInput, TextInputProps>(function IosTextInput({ value, ...props }, ref) {
  if (typeof value !== 'string') return <TextInput ref={ref} {...props} />;
  return <ControlledInput ref={ref} {...props} value={value} />;
});

const ControlledInput = forwardRef<TextInput, TextInputProps & { value: string }>(function ControlledInput(
  { value, onChange, ...props },
  ref
) {
  const { fontScale } = useWindowDimensions();
  const [typed, setTyped] = useState({ inField: value, sent: value, fontScale });
  const { send, next } = syncTypedText(typed, value, fontScale);

  useLayoutEffect(() => {
    if (send) setTyped(next);
  });

  return (
    <TextInput
      ref={ref}
      {...props}
      value={send ? value : undefined}
      defaultValue={next.sent}
      onChange={event => {
        const inField = event.nativeEvent.text;
        setTyped(current => ({ ...current, inField }));
        onChange?.(event);
      }}
    />
  );
});
