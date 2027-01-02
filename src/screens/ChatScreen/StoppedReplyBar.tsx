import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import type { Message } from '../../types';
import { canContinueAssistantMessage, continuationInstruction } from '../../chats/interruptedResponse';
import { clearReplyStopped, useStoppedReplyStore } from '../../chats/stoppedReplyStore';
import { SIZES } from '../../design/tokens';
import { SPACING, TYPOGRAPHY } from '../../constants';

export interface StoppedReplyBarProps {
  chatId: string | null | undefined;
  messages: Message[];
  /** True while a reply, image or research run is active in this chat. */
  busy: boolean;
  colors: { primary: string; text: string; textSecondary: string; border: string; surface: string; background: string };
  onResume: (text: string) => void;
}

/**
 * Shown after Stop ends a reply that left some text. Stop stays the only control while writing;
 * this bar offers Resume (continue from where the reply stopped) once it has stopped.
 */
export const StoppedReplyBar: React.FC<StoppedReplyBarProps> = ({ chatId, messages, busy, colors, onResume }) => {
  const stopped = useStoppedReplyStore((s) => (chatId ? !!s.stopped[chatId] : false));
  if (!chatId || !stopped || busy) return null;
  const last = messages[messages.length - 1];
  if (!last || last.role !== 'assistant' || last.isSystemInfo || !canContinueAssistantMessage(last)) return null;
  const resume = () => { clearReplyStopped(chatId); onResume(continuationInstruction()); };
  const dismiss = () => clearReplyStopped(chatId);
  return (
    <View
      testID="stopped-reply-bar"
      style={[styles.row, { backgroundColor: colors.surface, borderTopColor: colors.border }]}
      accessibilityLiveRegion="polite"
    >
      <Text style={[styles.label, { color: colors.textSecondary }]} numberOfLines={1}>Reply stopped</Text>
      <TouchableOpacity
        testID="stopped-reply-resume"
        accessibilityRole="button"
        accessibilityLabel="Resume the stopped reply"
        onPress={resume}
        style={[styles.resumeButton, { borderColor: colors.border, backgroundColor: colors.background }]}
      >
        <Icon name="play" size={13} color={colors.primary} />
        <Text style={[styles.resumeText, { color: colors.primary }]}>Resume</Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID="stopped-reply-dismiss"
        accessibilityRole="button"
        accessibilityLabel="Dismiss the resume offer"
        onPress={dismiss}
        style={styles.dismissButton}
      >
        <Icon name="x" size={16} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  label: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  resumeButton: {
    flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, borderWidth: 1, borderRadius: 16,
    paddingHorizontal: SPACING.sm, minHeight: SIZES.touchTarget,
  },
  resumeText: { ...TYPOGRAPHY.label },
  dismissButton: { width: SIZES.touchTarget, height: SIZES.touchTarget, alignItems: 'center', justifyContent: 'center' },
});
