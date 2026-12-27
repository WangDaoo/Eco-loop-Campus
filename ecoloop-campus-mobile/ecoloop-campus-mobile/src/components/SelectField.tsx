import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '../theme/colors';
import { typeScale } from '../theme/typography';
import { Text } from './AppText';
import { ListGroup, ListRow } from './List';
import { EmptyState } from './Notice';
import { Sheet } from './Sheet';
import { FieldMessage, fieldStyles, TextField } from './TextField';

export type SelectOption = {
  id: string;
  label: string;
  description?: string;
  leading?: React.ReactNode;
  /** Ví dụ nhãn trạng thái của trạm. */
  trailing?: React.ReactNode;
};

const SEARCH_THRESHOLD = 8;

function searchable(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();
}

/** Chọn một mục trong danh sách dài. Có ô tìm (không cần gõ dấu) khi danh sách quá một màn hình. */
export function SelectField({
  label,
  options,
  value,
  onChange,
  placeholder = 'Chọn',
  helper,
  error,
  sheetTitle,
}: {
  label: string;
  options: SelectOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
  helper?: string;
  error?: string;
  sheetTitle?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find(option => option.id === value);
  const matches = useMemo(() => {
    const needle = searchable(query.trim());
    return needle ? options.filter(option => searchable(`${option.label} ${option.description ?? ''}`).includes(needle)) : options;
  }, [options, query]);

  const close = () => {
    setOpen(false);
    setQuery('');
  };

  return (
    <View style={fieldStyles.field}>
      <Text style={fieldStyles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${selected?.label ?? placeholder}`}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [fieldStyles.box, styles.box, Boolean(error) && styles.boxError, pressed && styles.pressed]}
      >
        {selected?.leading}
        <View style={styles.value}>
          <Text style={[typeScale.body, !selected && styles.placeholder]} numberOfLines={1}>{selected?.label ?? placeholder}</Text>
          {selected?.description ? <Text style={styles.description} numberOfLines={1}>{selected.description}</Text> : null}
        </View>
        <Ionicons name="chevron-down" size={18} color={colors.ink2} />
      </Pressable>
      <FieldMessage error={error} helper={helper} />

      <Sheet visible={open} onClose={close} title={sheetTitle ?? label}>
        {options.length > SEARCH_THRESHOLD ? (
          <TextField label="Tìm nhanh" icon="search" value={query} onChangeText={setQuery} autoCorrect={false} placeholder="Gõ tên, không cần dấu" />
        ) : null}
        {matches.length ? (
          <ListGroup>
            {matches.map(option => (
              <ListRow
                key={option.id}
                title={option.label}
                subtitle={option.description}
                leading={option.leading}
                selected={option.id === value}
                trailing={option.trailing}
                onPress={() => {
                  onChange(option.id);
                  close();
                }}
              />
            ))}
          </ListGroup>
        ) : (
          <EmptyState icon="search" title={query ? 'Không tìm thấy mục phù hợp' : 'Chưa có mục nào để chọn'} />
        )}
      </Sheet>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { paddingVertical: 8 },
  boxError: { borderColor: colors.danger },
  pressed: { backgroundColor: colors.surfaceSunken },
  value: { flex: 1, minWidth: 0 },
  placeholder: { color: colors.ink3 },
  description: { ...typeScale.caption, color: colors.ink3 },
});
