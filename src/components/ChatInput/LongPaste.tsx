import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { FONT_SIZE } from '../../constants';
import { LONG_PASTE_CHARS, MAX_TOTAL_CHARS } from '../../services/longMessage';
import { clearHeldPaste, loadHeldPaste, saveHeldPaste } from '../../chats/longPasteStore';
import { ICON_BUTTON } from '../../constants/touch';

const SAVE_FAILED = 'The pasted text is kept in this chat for now, but it could not be saved on this device. It will be lost if the app closes.';

/**
 * Text pasted into the box above LONG_PASTE_CHARS is held here instead of in the box, which would have to draw all of it.
 * It shows as one chip ("Pasted text, 140,000 characters") and is added in front of whatever is typed when the message is sent.
 * A message that long is then sent as numbered parts (services/longMessage.ts).
 * If saving the held text fails, the text stays held in memory and the person is told plainly (it is not dropped silently).
 */
export function useLongPaste(onTooLong: () => void, draftKey?: string) {
  const [held, setHeld] = useState('');
  const [saveError, setSaveError] = useState('');
  const heldRef = useRef(held);
  heldRef.current = held;
  const keyRef = useRef(draftKey);
  keyRef.current = draftKey;
  const mountedRef = useRef(true);
  useEffect(() => () => { mountedRef.current = false; }, []);
  // A long paste is kept in chunked storage for the chat, so killing the app does not lose it (ordinary chats only).
  useEffect(() => {
    let alive = true;
    // Leaving a chat drops its chip from view right away; the text itself stays saved for that chat.
    setHeld('');
    setSaveError('');
    if (!draftKey) return undefined;
    void loadHeldPaste(draftKey).then((text) => {
      if (alive && keyRef.current === draftKey) setHeld((previous) => previous || text);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [draftKey]);
  const persistHeld = useCallback(async (key: string, text: string): Promise<boolean> => {
    try {
      await saveHeldPaste(key, text);
      if (mountedRef.current && keyRef.current === key) setSaveError('');
      return true;
    } catch {
      if (mountedRef.current && keyRef.current === key) {
        setSaveError(SAVE_FAILED);
        Alert.alert('Pasted text not saved', SAVE_FAILED);
      }
      return false;
    }
  }, []);
  const keep = useCallback((text: string) => {
    setHeld(text);
    const key = keyRef.current;
    if (!key) return;
    if (text) { void persistHeld(key, text); }
    else {
      setSaveError('');
      void clearHeldPaste(key).then(() => { if (mountedRef.current && keyRef.current === key) setSaveError(''); }).catch(() => undefined);
    }
  }, [persistHeld]);
  /** True when the text was taken into the chip (the box should then be emptied). */
  const take = (text: string): boolean => {
    if (text.length <= LONG_PASTE_CHARS) return false;
    const next = held ? `${held}\n\n${text}` : text;
    if (next.length > MAX_TOTAL_CHARS) {
      // Keep the pasted text in the box instead of clearing it, so nothing is lost when the message is too long.
      onTooLong();
      return false;
    }
    keep(next);
    return true;
  };
  /** Tries to save the held text again after a storage failure. */
  const retrySave = useCallback((): Promise<boolean> => {
    const key = keyRef.current;
    const text = heldRef.current;
    if (!key || !text) return Promise.resolve(true);
    return persistHeld(key, text);
  }, [persistHeld]);
  return {
    held, take, retrySave, saveError,
    clear: () => keep(''),
    compose: (typed: string) => [held, typed.trim()].filter(Boolean).join('\n\n'),
  };
}

export const LongPasteChip: React.FC<{ chars: number; onRemove: () => void; warning?: string; onRetry?: () => void }> = ({ chars, onRemove, warning, onRetry }) => {
  const { colors } = useTheme();
  if (!chars) return null;
  return (
    <View testID="long-paste-chip" style={styles.row}>
      <Icon name="file-text" size={16} color={colors.primary} />
      <Text style={[styles.label, { color: colors.text }]}>{`Pasted text, ${chars.toLocaleString()} characters. It sends in numbered parts.`}</Text>
      <TouchableOpacity style={ICON_BUTTON} onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove pasted text" testID="long-paste-remove"><Icon name="x" size={18} color={colors.textMuted} /></TouchableOpacity>
      {!!warning && (
        <View style={styles.warningRow} testID="long-paste-warning">
          <Text style={[styles.warning, { color: colors.error }]}>{warning}</Text>
          {onRetry ? (
            <TouchableOpacity onPress={onRetry} accessibilityRole="button" accessibilityLabel="Save pasted text again" testID="long-paste-retry">
              <Text style={[styles.retry, { color: colors.primary }]}>Save again</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  label: { flex: 1 },
  warningRow: { width: '100%', gap: 4, paddingLeft: 24 },
  warning: { fontSize: FONT_SIZE.small },
  retry: { fontSize: FONT_SIZE.small },
});
