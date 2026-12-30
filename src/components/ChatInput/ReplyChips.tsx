/** Ready next messages under a finished answer, and the size of a long draft. */
import React from 'react';
import { ScrollView, Text, TouchableOpacity } from 'react-native';
import { useChatStore } from '../../stores/chatStore';
import { useReadingPrefs } from '../../chats/readingPrefs';
import { replySuggestions } from '../../chats/replySuggestions';
import { estimateTokens } from '../../services/runCostBrake';
import { useThemedStyles } from '../../theme/useThemedStyles';
import type { ThemeColors } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';

interface Props { conversationId?: string | null; message: string; busy: boolean; onPick: (text: string) => void }

export const ReplyChips: React.FC<Props> = ({ conversationId, message, busy, onPick }) => {
  const styles = useThemedStyles(createStyles);
  const on = useReadingPrefs((s) => s.replyChips);
  const last = useChatStore((s) => {
    const messages = s.conversations.find((c) => c.id === conversationId)?.messages;
    return messages?.[messages.length - 1];
  });
  // A long draft says how long it is, so it can be trimmed before it fills a small model's memory.
  if (message.length > 600) {
    const words = message.trim().split(/\s+/).length;
    return <Text style={styles.size} testID="draft-size">{`${words.toLocaleString()} words, about ${estimateTokens(message).toLocaleString()} tokens`}</Text>;
  }
  if (!on || busy || message || last?.role !== 'assistant' || last.isSystemInfo) return null;
  const suggestions = replySuggestions(last.content);
  if (!suggestions.length) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row} testID="reply-chips">
      {suggestions.map((s) => (
        <TouchableOpacity key={s.label} onPress={() => onPick(s.send)} accessibilityRole="button" accessibilityLabel={s.label} style={styles.chip} testID={`reply-chip-${s.id}`}>
          <Text style={styles.label}>{s.label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );
};

const createStyles = (colors: ThemeColors) => ({
  row: { gap: SPACING.xs, paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  label: { ...TYPOGRAPHY.meta, color: colors.textSecondary },
  size: { ...TYPOGRAPHY.meta, color: colors.textMuted, paddingHorizontal: SPACING.md, paddingBottom: SPACING.xs },
});
