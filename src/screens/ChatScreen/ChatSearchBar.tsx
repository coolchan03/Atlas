import React from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';

export interface ChatSearchBarProps {
  query: string;
  onChangeQuery: (text: string) => void;
  /** 1-based position of the current match; 0 when nothing matches. */
  position: number;
  count: number;
  onPrevious: () => void;
  onNext: () => void;
  onClose: () => void;
}

/** The search field above a chat's messages: type to find, step through the matches, close. */
export const ChatSearchBar: React.FC<ChatSearchBarProps> = ({ query, onChangeQuery, position, count, onPrevious, onNext, onClose }) => {
  const { colors } = useTheme();
  const status = !query.trim() ? '' : count === 0 ? 'No matches' : `${position} of ${count}`;
  const hasMatches = count > 0;
  return (
    <View style={[styles.bar, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="chat-search-bar">
      <TextInput
        style={[styles.input, { color: colors.text, borderColor: colors.border }]}
        value={query}
        onChangeText={onChangeQuery}
        placeholder="Find in this chat"
        placeholderTextColor={colors.textMuted}
        autoCorrect={false}
        autoFocus
        returnKeyType="search"
        onSubmitEditing={() => { if (hasMatches) onNext(); }}
        accessibilityLabel="Find in this chat"
        testID="chat-search-input"
      />
      <Text style={[styles.status, { color: colors.textSecondary }]} testID="chat-search-status" accessibilityLiveRegion="polite">{status}</Text>
      <TouchableOpacity onPress={onPrevious} disabled={!hasMatches} accessibilityRole="button" accessibilityLabel="Previous match" accessibilityState={{ disabled: !hasMatches }} testID="chat-search-previous" style={styles.button}>
        <Icon name="chevron-up" size={18} color={hasMatches ? colors.text : colors.textMuted} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onNext} disabled={!hasMatches} accessibilityRole="button" accessibilityLabel="Next match" accessibilityState={{ disabled: !hasMatches }} testID="chat-search-next" style={styles.button}>
        <Icon name="chevron-down" size={18} color={hasMatches ? colors.text : colors.textMuted} />
      </TouchableOpacity>
      <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close search" testID="chat-search-close" style={styles.button}>
        <Icon name="x" size={18} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, gap: SPACING.sm },
  input: { flex: 1, borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 48, ...TYPOGRAPHY.bodySmall },
  status: { ...TYPOGRAPHY.meta },
  button: { minWidth: 48, minHeight: 48, alignItems: 'center' as const, justifyContent: 'center' as const },
});
