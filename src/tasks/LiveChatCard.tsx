import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { useChatStore } from '../stores';
import { handleStopFn } from '../screens/ChatScreen/useChatGenerationActions';
import { SPACING, TYPOGRAPHY } from '../constants';

/** How much of the reply is shown: the newest part, so the words being written now are always on screen. */
export const LIVE_TAIL_CHARS = 600;

/** The end of a reply as it is written: the newest characters, starting at a word. Pure. */
export function liveTail(text: string, max = LIVE_TAIL_CHARS): string {
  if (text.length <= max) return text;
  const cut = text.slice(text.length - max);
  const space = cut.indexOf(' ');
  return `...${space > 0 && space < 40 ? cut.slice(space + 1) : cut}`;
}

/**
 * A chat reply being written right now, shown in the Task center: which chat it is, the newest words as they come, and Stop.
 * Reads the chat store only (a projection); Stop is the chat's own stop, so the reply, research and read-aloud all stop the same way.
 */
export const LiveChatCard: React.FC = () => {
  const { colors } = useTheme();
  const streaming = useChatStore((s) => s.isStreaming);
  const text = useChatStore((s) => s.streamingMessage);
  const forId = useChatStore((s) => s.streamingForConversationId);
  const title = useChatStore((s) => s.conversations.find((c) => c.id === s.streamingForConversationId)?.title);
  if (!streaming) return null;
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="live-chat" accessibilityLabel={forId ? `Live chat ${forId}` : 'Live chat'}>
      <View style={styles.row}>
        <Icon name="message-circle" size={18} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]} numberOfLines={1}>{title || 'Chat reply'}</Text>
        <TouchableOpacity onPress={() => { void handleStopFn({ isGeneratingImage: false }); }} accessibilityRole="button" accessibilityLabel="Stop this reply" testID="live-chat-stop" style={[styles.action, { borderColor: colors.border }]}>
          <Text style={{ color: colors.primary }}>Stop</Text>
        </TouchableOpacity>
      </View>
      <Text style={{ color: colors.textSecondary }} testID="live-chat-text">{text ? liveTail(text) : 'Starting the reply...'}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 12, padding: SPACING.lg, gap: SPACING.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, flexWrap: 'wrap' },
  title: { ...TYPOGRAPHY.body, flexShrink: 1 },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, minHeight: 44, justifyContent: 'center' },
});
