/** Transparent approvals and saved grants with a revoke control for each saved yes (audit H09). */
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { useChatStore } from '../stores/chatStore';
import { useToolApprovalRequests } from '../services/tools/toolApprovalRequests';
import { useToolApprovals } from '../services/tools/toolApprovals';
import { describeSavedGrants, explainPendingApproval, type SavedGrant } from './approvals';

function revoke(grant: SavedGrant): void {
  const store = useToolApprovals.getState();
  if (grant.kind === 'always' && grant.tool) {
    useToolApprovals.setState((state) => ({ alwaysAllowed: state.alwaysAllowed.filter((tool) => tool !== grant.tool) }));
  } else if (grant.kind === 'chat' && grant.chatId && grant.tool) {
    store.revokeForChat(grant.chatId, grant.tool);
  } else if (grant.kind === 'run' && grant.chatId) {
    store.revokeRun(grant.chatId);
  }
}

export const ApprovalsPanel: React.FC = () => {
  const { colors } = useTheme();
  const pending = useToolApprovalRequests((state) => state.pending);
  const allowedByChat = useToolApprovals((state) => state.allowedByChat);
  const alwaysAllowed = useToolApprovals((state) => state.alwaysAllowed);
  const runGranted = useToolApprovals((state) => state.runGranted);
  const conversations = useChatStore((state) => state.conversations);
  const titles = Object.fromEntries(conversations.map((chat) => [chat.id, chat.title || 'this chat']));
  const grants = describeSavedGrants({ allowedByChat, alwaysAllowed, runGranted }, titles);
  return (
    <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]} testID="approvals-panel">
      <Text style={[styles.title, { color: colors.text }]}>Approvals and saved permissions</Text>
      <Text style={[styles.meta, { color: colors.textSecondary }]}>Every prompt explains the exact target, what it changes, what leaves this device and how long a yes lasts. Answer a waiting prompt in the panel that appears over the app.</Text>
      {pending.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="approvals-none">Nothing is waiting for approval.</Text>}
      {pending.map((request) => {
        const explained = explainPendingApproval(request);
        return (
          <View key={request.id} style={[styles.row, { borderColor: colors.border }]} testID={`pending-approval-${request.id}`}>
            <Text style={[styles.meta, { color: colors.text }]}>{request.tool} · {explained.riskLabel}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Target: {explained.resource}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>{explained.sideEffect} {explained.dataTransmitted}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>Scope: {explained.scope} Duration: {explained.duration}</Text>
          </View>
        );
      })}
      <Text style={[styles.subtitle, { color: colors.text }]}>Saved yes answers you can take back</Text>
      {grants.length === 0 && <Text style={[styles.meta, { color: colors.textSecondary }]} testID="grants-none">No saved permissions. Each risky action asks every time.</Text>}
      {grants.map((grant) => (
        <View key={grant.id} style={[styles.row, { borderColor: colors.border }]} testID={`grant-${grant.id}`}>
          <Text style={[styles.meta, { color: colors.text }]}>{grant.label}</Text>
          <Text style={[styles.meta, { color: colors.textSecondary }]}>{grant.detail}</Text>
          <TouchableOpacity
            onPress={() => revoke(grant)}
            accessibilityRole="button"
            accessibilityLabel={`Revoke ${grant.label}`}
            testID={`grant-revoke-${grant.id}`}
            style={[styles.action, { borderColor: colors.border }]}
          >
            <Text style={[styles.meta, { color: colors.primary }]}>Revoke</Text>
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: SPACING.md, gap: SPACING.sm },
  title: { ...TYPOGRAPHY.h3 },
  subtitle: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, borderRadius: 6, padding: SPACING.sm, gap: 2 },
  action: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center', marginTop: SPACING.xs },
});
