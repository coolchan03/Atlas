import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { LONG_PASTE_CHARS, MAX_TOTAL_CHARS } from '../../services/longMessage';
import { clearHeldPaste, loadHeldPaste, saveHeldPaste } from '../../chats/longPasteStore';

/**
 * Text pasted into the box above LONG_PASTE_CHARS is held here instead of in the box, which would have to draw all of it.
 * It shows as one chip ("Pasted text, 140,000 characters") and is added in front of whatever is typed when the message is sent.
 * A message that long is then sent as numbered parts (services/longMessage.ts).
 */
export function useLongPaste(onTooLong: () => void, draftKey?: string) {
  const [held, setHeld] = useState('');
  const keyRef = useRef(draftKey);
  keyRef.current = draftKey;
  // A long paste is kept in chunked storage for the chat, so killing the app does not lose it (ordinary chats only).
  useEffect(() => {
    let alive = true;
    // Leaving a chat drops its chip from view right away; the text itself stays saved for that chat.
    setHeld('');
    if (!draftKey) return undefined;
    void loadHeldPaste(draftKey).then((text) => {
      if (alive && keyRef.current === draftKey) setHeld((previous) => previous || text);
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [draftKey]);
  const keep = (text: string) => {
    setHeld(text);
    const key = keyRef.current;
    if (!key) return;
    if (text) void saveHeldPaste(key, text).catch(() => undefined);
    else void clearHeldPaste(key).catch(() => undefined);
  };
  /** True when the text was taken into the chip (the box should then be emptied). */
  const take = (text: string): boolean => {
    if (text.length <= LONG_PASTE_CHARS) return false;
    const next = held ? `${held}\n\n${text}` : text;
    if (next.length > MAX_TOTAL_CHARS) { onTooLong(); return true; }
    keep(next);
    return true;
  };
  return { held, take, clear: () => keep(''), compose: (typed: string) => [held, typed.trim()].filter(Boolean).join('\n\n') };
}

export const LongPasteChip: React.FC<{ chars: number; onRemove: () => void }> = ({ chars, onRemove }) => {
  const { colors } = useTheme();
  if (!chars) return null;
  return (
    <View testID="long-paste-chip" style={styles.row}>
      <Icon name="file-text" size={16} color={colors.primary} />
      <Text style={[styles.label, { color: colors.text }]}>{`Pasted text, ${chars.toLocaleString()} characters. It sends in numbered parts.`}</Text>
      <TouchableOpacity onPress={onRemove} accessibilityRole="button" accessibilityLabel="Remove pasted text" testID="long-paste-remove"><Icon name="x" size={18} color={colors.textMuted} /></TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  label: { flex: 1 },
});
