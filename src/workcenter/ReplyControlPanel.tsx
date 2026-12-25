/** Pause and resume the active reply and show its context budget (audit E06). */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';
import { messageContextBudget, pauseReply, resumeReply, useReplyControl } from './replyControl';

export interface ReplyControlPanelProps {
  /** Smaller layout for the chat composer, where the reply is written. All controls and test ids stay the same. */
  compact?: boolean;
}

export const ReplyControlPanel: React.FC<ReplyControlPanelProps> = ({ compact = false }) => {
  const { colors } = useTheme();
  const activeId = useChatStore((state) => state.activeConversationId);
  const conversations = useChatStore((state) => state.conversations);
  const contextLength = useAppStore((state) => state.settings.contextLength);
  const paused = useReplyControl((state) => (activeId ? !!state.paused[activeId] : false));
  const chat = activeId ? conversations.find((conversation) => conversation.id === activeId) : undefined;
  const budget = useMemo(() => {
    const list = chat?.messages ?? [];
    return messageContextBudget({
      messages: list.map((message) => ({ content: message.content })),
      maxTokens: contextLength || 4096,
    });
  }, [chat, contextLength]);
  return (
    <View style={[styles.card, compact && styles.cardCompact, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="reply-control">
      <Text style={[compact ? styles.titleCompact : styles.title, { color: colors.text }]}>Current reply and context</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="reply-budget">
        {budget.label}{compact ? '' : ' This is an estimate from the text (about 4 characters to a token).'}
      </Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]} testID="reply-state">
        {!activeId
          ? 'Open a chat to pause its reply.'
          : paused
            ? 'Pause requested. The reply stops before its next step; Resume continues the same reply.'
            : 'The reply runs normally. Stop in the chat cancels it now.'}
      </Text>
      <View style={styles.row}>
        <TouchableOpacity
          onPress={() => activeId && pauseReply(activeId)}
          disabled={!activeId || paused}
          accessibilityRole="button"
          accessibilityLabel="Pause reply"
          testID="reply-pause"
          style={[styles.action, { borderColor: colors.border }]}
        >
          <Text style={[styles.meta, { color: !activeId || paused ? colors.textMuted : colors.primary }]}>Pause reply</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => activeId && resumeReply(activeId)}
          disabled={!activeId || !paused}
          accessibilityRole="button"
          accessibilityLabel="Resume reply"
          testID="reply-resume"
          style={[styles.action, { borderColor: colors.border }]}
        >
          <Text style={[styles.meta, { color: !activeId || !paused ? colors.textMuted : colors.primary }]}>Resume reply</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  cardCompact: { padding: SPACING.sm, gap: SPACING.xs, marginHorizontal: SPACING.md, marginBottom: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  titleCompact: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
});
