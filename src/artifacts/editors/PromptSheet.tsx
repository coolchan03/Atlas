/**
 * A small dialog that asks for one line of text (a file name, a folder, a link), the same on Android, Windows and iOS.
 * If `onSubmit` throws, its message is shown under the field and the dialog stays open.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { keepPress } from '../../utils/pressGuard';
import { RADII, SIZES } from '../../design/tokens';
import { Button } from '../../components/Button';

interface Props {
  visible: boolean;
  title: string;
  label: string;
  initial?: string;
  placeholder?: string;
  confirm: string;
  /** A line under the field, such as what an empty answer means. */
  hint?: string;
  allowEmpty?: boolean;
  onSubmit: (value: string) => void;
  onCancel: () => void;
}

export function PromptSheet({ visible, title, label, initial = '', placeholder, confirm, hint, allowEmpty, onSubmit, onCancel }: Props) {
  const { colors } = useTheme();
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  useEffect(() => { if (visible) { setValue(initial); setError(''); } }, [visible, initial]);
  const submit = () => {
    try { onSubmit(value.trim()); } catch (e) { setError((e as Error).message); }
  };
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable style={[styles.scrim, { backgroundColor: colors.overlay }]} onPress={onCancel} accessibilityLabel="Close">
        <Pressable style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]} onPress={keepPress}>
          <Text style={[styles.title, { color: colors.text }]} accessibilityRole="header">{title}</Text>
          <TextInput value={value} onChangeText={(t) => { setValue(t); setError(''); }} autoFocus placeholder={placeholder} placeholderTextColor={colors.textMuted}
            accessibilityLabel={label} testID="prompt-input" onSubmitEditing={submit} returnKeyType="done"
            style={[styles.input, { color: colors.text, borderColor: error ? colors.error : colors.border }]} />
          {!!hint && <Text style={[styles.hint, { color: colors.textMuted }]}>{hint}</Text>}
          {!!error && <Text style={[styles.hint, { color: colors.error }]} testID="prompt-error" accessibilityLiveRegion="polite">{error}</Text>}
          <View style={styles.actions}>
            <Button title="Cancel" variant="ghost" size="small" onPress={onCancel} />
            <Button title={confirm} size="small" onPress={submit} disabled={!allowEmpty && !value.trim()} testID="prompt-confirm" />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', padding: SPACING.lg },
  card: { borderRadius: RADII.lg, borderWidth: StyleSheet.hairlineWidth, padding: SPACING.lg, gap: SPACING.sm, maxWidth: 480, width: '100%', alignSelf: 'center' },
  title: { ...TYPOGRAPHY.h3 },
  input: { ...TYPOGRAPHY.body, borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget },
  hint: { ...TYPOGRAPHY.bodySmall },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: SPACING.sm },
});
