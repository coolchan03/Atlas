/**
 * Urgent approval bar (AG-01): when a tool step is waiting for the person's yes, a compact bar stays
 * docked above the composer in every chat and opens the full approvals sheet with one tap.
 */
import React, { useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../../theme';
import { SPACING, TYPOGRAPHY } from '../../constants';
import { SIZES } from '../../design/tokens';
import { AppSheet } from '../../components/AppSheet';
import { ApprovalsPanel } from '../../workcenter/ApprovalsPanel';
import { useToolApprovalRequests } from '../../services/tools/toolApprovalRequests';

export const ApprovalAlertBar: React.FC = () => {
  const { colors } = useTheme();
  const pending = useToolApprovalRequests((s) => s.pending);
  const [open, setOpen] = useState(false);
  if (pending.length === 0) return null;
  const count = pending.length;
  const warning = colors.warning ?? colors.primary;
  return (
    <>
      <TouchableOpacity
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`${count} step${count === 1 ? '' : 's'} need${count === 1 ? 's' : ''} your approval. Review.`}
        testID="chat-urgent-approval"
        style={[styles.bar, { borderTopColor: colors.border, backgroundColor: colors.surface }]}
      >
        <Icon name="alert-circle" size={16} color={warning} />
        <Text style={[styles.text, { color: colors.text }]} numberOfLines={1} accessibilityLiveRegion="polite">Approval needed · {count} waiting</Text>
        <Text style={[styles.link, { color: colors.primary }]}>Review</Text>
      </TouchableOpacity>
      <AppSheet visible={open} onClose={() => setOpen(false)} title="Approvals" enableDynamicSizing>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled" testID="chat-approvals-scroll">
          <ApprovalsPanel />
        </ScrollView>
      </AppSheet>
    </>
  );
};

const styles = StyleSheet.create({
  bar: { flexShrink: 0, flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.md, minHeight: SIZES.touchTarget, borderTopWidth: StyleSheet.hairlineWidth },
  text: { ...TYPOGRAPHY.bodySmall, flex: 1 },
  link: { ...TYPOGRAPHY.bodySmall },
  scroll: { flexShrink: 1 },
  sheetContent: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.lg },
});
