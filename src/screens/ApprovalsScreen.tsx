import React from 'react';
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useApprovalQueue, type ApprovalItem } from '../services/approvals/approvalQueue';

/** Approve opens the share sheet with the draft; the draft leaves the list only once it was actually shared. */
async function approve(item: ApprovalItem): Promise<void> {
  const result = await Share.share({ title: item.title, message: item.body });
  if (result.action === Share.sharedAction) useApprovalQueue.getState().remove(item.id);
}

export const ApprovalsScreen: React.FC = () => {
  const { colors } = useTheme();
  const items = useApprovalQueue((st) => st.items);
  const remove = useApprovalQueue((st) => st.remove);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="approvals-screen">
      <ScreenHeader title="Approvals" />
      <ScrollView contentContainerStyle={styles.list}>
        <Text style={[styles.description, { color: colors.textSecondary }]}>
          Drafts Atlas prepared for you. Nothing is sent until you tap Approve, which opens the share sheet.
        </Text>
        {items.length === 0 ? (
          <Text style={[styles.meta, { color: colors.textSecondary }]} testID="approvals-empty">Nothing waiting for you.</Text>
        ) : items.map((item) => (
          <View key={item.id} style={[styles.row, { borderColor: colors.border }]} testID={`approval-${item.id}`}>
            <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
            <Text style={[styles.body, { color: colors.text }]}>{item.body}</Text>
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => void approve(item)} accessibilityRole="button" testID={`approval-approve-${item.id}`}>
                <Text style={[styles.action, { color: colors.primary }]}>Approve</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => remove(item.id)} accessibilityRole="button" testID={`approval-dismiss-${item.id}`}>
                <Text style={[styles.action, { color: colors.textSecondary }]}>Dismiss</Text>
              </TouchableOpacity>
            </View>
          </View>
        ))}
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
