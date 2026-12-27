/** Pause and resume the active reply. Token use is shown only when the advanced AI-usage setting is on (audit E06). */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';
import { messageContextBudget, pauseReply, resumeReply, useReplyControl } from './replyControl';

export interface ReplyControlPanelProps {
  /** One quiet row for the chat composer: one action button, no card, no status text. */
  compact?: boolean;
  /** Target chat for the composer row, so it can show before the chat store selects it. */
  chatId?: string | null;
}

export const ReplyControlPanel: React.FC<ReplyControlPanelProps> = ({ compact = false, chatId }) => {
  const { colors } = useTheme();
  const activeId = useChatStore((state) => state.activeConversationId);
  const targetId = chatId ?? activeId;
  const conversations = useChatStore((state) => state.conversations);
  const contextLength = useAppStore((state) => state.settings.contextLength);
  const showUsage = !!useAppStore((state) => state.settings.showGenerationDetails);
  const paused = useReplyControl((state) => (targetId ? !!state.paused[targetId] : false));
  const chat = targetId ? conversations.find((conversation) => conversation.id === targetId) : undefined;
  const budget = useMemo(() => {
    if (!showUsage) return null;
    const list = chat?.messages ?? [];
    return messageContextBudget({
      messages: list.map((message) => ({ content: message.content })),
      maxTokens: contextLength || 4096,
    });
  }, [chat, contextLength, showUsage]);

  if (compact) {
    if (!targetId) return null;
    return (
      <View style={styles.compactRow} testID="reply-control">
        {!!budget && (
          <Text style={[styles.meta, styles.compactBudget, { color: colors.textSecondary }]} numberOfLines={1} testID="reply-budget">
            {budget.label}
          </Text>
        )}
        <TouchableOpacity
          onPress={() => (paused ? resumeReply(targetId) : pauseReply(targetId))}
          accessibilityRole="button"
          accessibilityLabel={paused ? 'Resume reply' : 'Pause reply'}
          testID={paused ? 'reply-resume' : 'reply-pause'}
          style={[styles.compactAction, { borderColor: colors.border, backgroundColor: colors.surface }]}
        >
          <Icon name={paused ? 'play' : 'pause'} size={14} color={colors.primary} />
          <Text style={[styles.actionText, { color: colors.primary }]}>{paused ? 'Resume' : 'Pause'}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="reply-control">
      <Text style={[styles.title, { color: colors.text }]}>Current reply</Text>
      {!!budget && (
        <Text style={[styles.meta, { color: colors.textSecondary }]} testID="reply-budget">
          {budget.label} This is an estimate from the text (about 4 characters to a token).
        </Text>
      )}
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
          <Text style={[styles.actionText, { color: !activeId || paused ? colors.textMuted : colors.primary }]}>Pause reply</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={() => activeId && resumeReply(activeId)}
          disabled={!activeId || !paused}
          accessibilityRole="button"
          accessibilityLabel="Resume reply"
          testID="reply-resume"
          style={[styles.action, { borderColor: colors.border }]}
        >
          <Text style={[styles.actionText, { color: !activeId || !paused ? colors.textMuted : colors.primary }]}>Resume reply</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  compactRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingBottom: 2 },
  compactBudget: { flex: 1, flexShrink: 1 },
  title: { ...TYPOGRAPHY.h3 },
  meta: { ...TYPOGRAPHY.meta },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  action: { borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, minHeight: 48, justifyContent: 'center' },
  compactAction: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 24, paddingHorizontal: SPACING.md, minHeight: 48 },
  actionText: { ...TYPOGRAPHY.meta },
});
