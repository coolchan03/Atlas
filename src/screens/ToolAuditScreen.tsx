import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useWideLayout } from '../hooks/useWideLayout';
import { Button } from '../components/Button';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ScreenHeader } from '../components/ScreenHeader';
import { useToolAudit, type ToolAuditEntry } from '../services/tools/toolAudit';
import { EmptyState } from '../components/EmptyState';

const STATUS_LABEL: Record<ToolAuditEntry['status'], string> = {
  ok: 'ran',
  empty: 'ran, no result',
  error: 'failed',
  refused: 'refused',
};
const APPROVAL_LABEL: Record<NonNullable<ToolAuditEntry['approval']>, string> = {
  'not-needed': 'no approval needed',
  'policy-allowed': 'allowed by an existing rule',
  'person-approved': 'approved by you',
  'person-denied': 'you declined',
  refused: 'refused before asking',
};
const VERIFY_LABEL: Record<NonNullable<ToolAuditEntry['verification']>, string> = {
  'not-applicable': 'nothing to check',
  unverified: 'not checked',
  verified: 'checked',
  failed: 'failed',
};

/** The one-line decision part of an entry: approval, whether it ran, and the check state. */
function decisionLine(entry: ToolAuditEntry): string {
  const parts: string[] = [];
  if (entry.approval) parts.push(`Approval: ${APPROVAL_LABEL[entry.approval] ?? entry.approval}`);
  if (entry.executed !== undefined) parts.push(entry.executed ? 'Ran: yes' : 'Ran: no');
  if (entry.verification) parts.push(`Check: ${VERIFY_LABEL[entry.verification] ?? entry.verification}`);
  return parts.join(' · ');
}

/** Persisted tool calls on this phone, newest first. Session-only calls stay out of the global history. */
export const ToolAuditScreen: React.FC = () => {
  const wide = useWideLayout(1000);
  const navigation = useNavigation<any>();
  const { colors } = useTheme();
  const entries = useToolAudit((st) => st.entries);
  const visibleEntries = entries.filter((entry) => !entry.ephemeral);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="tool-audit-screen">
      <ScreenHeader title="Tool audit" />
      <ScrollView contentContainerStyle={[styles.list, wide.column]}>
        {visibleEntries.length === 0 ? (
          <View style={styles.emptyWrap}>
            <EmptyState icon="tool" title="No tool calls yet" body="Tool calls appear here after Atlantis uses one in a chat." testID="tool-audit-empty" />
            <Button title="Open Chats" variant="outline" size="small" onPress={() => navigation.navigate('Main', { screen: 'ChatsTab' })} testID="tool-audit-open-chats" />
          </View>
        ) : visibleEntries.map((entry) => (
          <View key={entry.id} style={[styles.row, { borderColor: colors.border }]} testID={`tool-audit-${entry.id}`}>
            <Text style={[styles.title, { color: colors.text }]}>{entry.tool}</Text>
            <Text style={[styles.meta, { color: colors.textSecondary }]}>
              {`${STATUS_LABEL[entry.status]} · ${entry.risk} · ${new Date(entry.at).toLocaleString()} · ${entry.durationMs} ms`}
            </Text>
            {decisionLine(entry) ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{decisionLine(entry)}</Text> : null}
            {entry.proposedAction ? <Text style={[styles.body, { color: colors.text }]}>{`Proposed: ${entry.proposedAction}`}</Text> : null}
            {entry.inputSummary ? <Text style={[styles.body, { color: colors.text }]}>{entry.inputSummary}</Text> : null}
            {entry.outputSummary ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Output: ${entry.outputSummary}`}</Text> : null}
            {entry.changedResources?.length ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Resources named: ${entry.changedResources.join(', ')}`}</Text> : null}
            {entry.verificationNote ? <Text style={[styles.meta, { color: colors.textSecondary }]}>{`Verification: ${entry.verificationNote}`}</Text> : null}
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { padding: SPACING.lg, gap: SPACING.sm },
  emptyWrap: { alignItems: 'center' as const, gap: SPACING.sm },
  meta: { ...TYPOGRAPHY.meta },
  row: { borderWidth: 1, padding: SPACING.md, gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.body },
});
