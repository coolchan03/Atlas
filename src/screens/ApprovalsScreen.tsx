import React, { useMemo } from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useApprovalQueue, type ApprovalItem } from '../services/approvals/approvalQueue';
import { FEEDBACK_LABELS, useReplyFeedback } from '../services/replyFeedback';
import { EmptyState } from '../components/EmptyState';

/** Approve opens the share sheet with the draft; the draft leaves the list only once it was actually shared. */
async function approve(item: ApprovalItem): Promise<void> {
  const result = await Share.share({ title: item.title, message: item.body });
  if (result.action === Share.sharedAction) useApprovalQueue.getState().remove(item.id);
}

/** Feedback on replies waiting for a decision. Approve makes it a rule; Reject drops it. Nothing else changes either way. */
const FeedbackReview: React.FC = () => {
  const { colors } = useTheme();
  const all = useReplyFeedback((st) => st.items);
  const pending = useMemo(() => all.filter((x) => x.status === 'pending'), [all]);
  const approveFeedback = useReplyFeedback((st) => st.approve);
  const rejectFeedback = useReplyFeedback((st) => st.reject);
  return (
    <View testID="feedback-review">
      <Text style={[styles.title, { color: colors.text }]}>Reply feedback</Text>
      {pending.length === 0 ? (
        <EmptyState icon="check-circle" title="No feedback waiting" body="Feedback you give to Atlantis will be listed here while it waits to be applied." testID="feedback-empty" />
      ) : pending.map((item) => (
        <View key={item.id} style={[styles.row, { borderColor: colors.border }]} testID={`feedback-${item.id}`}>
          <Text style={[styles.title, { color: colors.text }]}>{FEEDBACK_LABELS[item.kind]}</Text>
          <Text style={[styles.body, { color: colors.text }]}>{item.excerpt}</Text>
          <View style={styles.actions}>
            <TouchableOpacity onPress={() => approveFeedback(item.id)} accessibilityRole="button" testID={`feedback-approve-${item.id}`}>
              <Text style={[styles.action, { color: colors.primary }]}>Approve as rule</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => rejectFeedback(item.id)} accessibilityRole="button" testID={`feedback-reject-${item.id}`}>
              <Text style={[styles.action, { color: colors.textSecondary }]}>Reject</Text>
            </TouchableOpacity>
          </View>
        </View>
      ))}
    </View>
  );
};

export const ApprovalsScreen: React.FC = () => {
  const { colors } = useTheme();
  const items = useApprovalQueue((st) => st.items);
  const remove = useApprovalQueue((st) => st.remove);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="approvals-screen">
      <ScreenHeader title="Approvals" />
      <ScrollView contentContainerStyle={styles.list}>
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          Drafts Atlantis prepared for you. Nothing is sent until you tap Approve, which opens the share sheet.
        </Text>
        {items.length === 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID="approvals-empty">Nothing waiting for you.</Text>
        ) : items.map((item) => (
          <View key={item.id} style={[styles.row, { borderColor: colors.border }]} testID={`approval-${item.id}`}>
            <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
            <Text style={[styles.body, { color: colors.text }]}>{item.body}</Text>
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => approve(item)} accessibilityRole="button" testID={`approval-approve-${item.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item.id)} accessibilityRole="button" testID={`approval-dismiss-${item.id}`}>
                <Text style={[styles.action, { color: colors.textSecondary }]}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
        <FeedbackReview />
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: SPACING.lg, gap: SPACING.sm },
  description: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
  actions: { flexDirection: 'row', gap: SPACING.lg, paddingTop: SPACING.xs },
  action: { ...TYPOGRAPHY.bodySmall },
});
