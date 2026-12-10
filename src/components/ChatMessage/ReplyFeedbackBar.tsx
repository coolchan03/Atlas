import React, { useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { FEEDBACK_LABELS, useReplyFeedback, type FeedbackKind } from '../../services/replyFeedback';

const KINDS = Object.keys(FEEDBACK_LABELS) as FeedbackKind[];

/** Three buttons under a reply. Tapping one saves the feedback for review; it changes nothing else. */
export const ReplyFeedbackBar: React.FC<{ messageId: string; reply: string }> = ({ messageId, reply }) => {
  const { colors } = useTheme();
  const submit = useReplyFeedback((s) => s.submit);
  const [saved, setSaved] = useState<FeedbackKind | null>(null);

  const press = (kind: FeedbackKind) => {
    submit(kind, messageId, reply);
    setSaved(kind);
  };

  return (
    <View style={styles.row} testID={`reply-feedback-${messageId}`}>
      {saved ? (
        <Text style={[styles.note, { color: colors.textSecondary }]} testID="reply-feedback-saved">
          Saved for review. Nothing changes until you approve it.
        </Text>
      ) : KINDS.map((kind) => (
        <TouchableOpacity
          key={kind}
          onPress={() => press(kind)}
          accessibilityRole="button"
          style={[styles.chip, { borderColor: colors.border }]}
          testID={`reply-feedback-${kind}`}
        >
          <Text style={[styles.label, { color: colors.textSecondary }]}>{FEEDBACK_LABELS[kind]}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs },
  chip: { borderWidth: 1, paddingHorizontal: SPACING.sm, paddingVertical: SPACING.xs },
  label: { ...TYPOGRAPHY.meta },
  note: { ...TYPOGRAPHY.meta },
});
