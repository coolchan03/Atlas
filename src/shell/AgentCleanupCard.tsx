/** Agents screen card: removes duplicate agents (active and archived) and links to Sync conflicts for the rest. */
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { useTheme } from '../theme';
import { SIZES, SPACING, TYPOGRAPHY, radius } from '../design/tokens';
import { useAgentStore } from '../stores/agentStore';
import { findAgentCleanupPlan } from '../agents/agentCleanup';
import { go } from './destinations';
import { syncConflictsParams } from '../screens/storage/syncConflictsTarget';

/** Shows only when there are duplicates, archived copies or unresolved sync conflict copies. */
export const AgentCleanupCard: React.FC = () => {
  const { colors, shape } = useTheme();
  const agents = useAgentStore((s) => s.agents);
  const archivedAgents = useAgentStore((s) => s.archivedAgents);
  const cleanupAgentDuplicates = useAgentStore((s) => s.cleanupAgentDuplicates);
  const plan = useMemo(() => findAgentCleanupPlan(agents, archivedAgents), [agents, archivedAgents]);
  const [result, setResult] = useState<string | null>(null);
  const removable = plan.summary.duplicateActiveIds.length + plan.summary.removedArchivedIds.length;
  const conflicts = plan.summary.unresolvedConflicts.length;

  if (!removable && !conflicts && !result) return null;

  const runCleanup = () => {
    const summary = cleanupAgentDuplicates();
    const removed = summary.duplicateActiveIds.length + summary.removedArchivedIds.length;
    if (!removed) {
      setResult('No duplicate agents to remove.');
      return;
    }
    setResult(`Removed ${removed} duplicate ${removed === 1 ? 'agent' : 'agents'}. Kept copies keep their facts and chats.`);
  };

  return (
    <View testID="agent-cleanup-card" style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius('lg', shape.radius) }]}>
      <View style={styles.head}>
        <Icon name="copy" size={SIZES.icon.sm} color={colors.primary} />
        <Text style={[styles.title, { color: colors.text }]}>Agent cleanup</Text>
      </View>
      {removable > 0 && (
        <Text testID="agent-cleanup-summary" style={[styles.body, { color: colors.textSecondary }]}>
          {`${removable} duplicate ${removable === 1 ? 'agent copy' : 'agent copies'} found in active and previous agents. Cleanup keeps one copy, moves facts and chats to it, and removes the rest.`}
        </Text>
      )}
      {removable > 0 && (
        <Pressable testID="agent-cleanup-run" accessibilityRole="button" accessibilityLabel="Clean up duplicate agents" onPress={runCleanup}
          style={[styles.btn, { backgroundColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
          <Text style={[styles.btnText, { color: colors.background }]}>Clean up duplicates</Text>
        </Pressable>
      )}
      {conflicts > 0 && (
        <>
          <Text testID="agent-cleanup-conflicts-summary" style={[styles.body, { color: colors.textSecondary }]}>
            {`${conflicts} sync conflict ${conflicts === 1 ? 'copy differs' : 'copies differ'} from the rest. Choose which version to keep.`}
          </Text>
          <Pressable testID="agent-cleanup-conflicts" accessibilityRole="button" accessibilityLabel="Review agent sync conflicts" onPress={() => go('StorageSettings', syncConflictsParams())}
            style={[styles.btn, styles.outline, { borderColor: colors.primary, borderRadius: radius('md', shape.radius) }]}>
            <Text style={[styles.btnText, { color: colors.primary }]}>Review sync conflicts</Text>
          </Pressable>
        </>
      )}
      {!!result && <Text testID="agent-cleanup-result" style={[styles.body, { color: colors.textSecondary }]}>{result}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, padding: SPACING.md, gap: SPACING.sm, marginBottom: SPACING.lg },
  head: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  title: { ...TYPOGRAPHY.h3 },
  body: { ...TYPOGRAPHY.bodySmall },
  btn: { minHeight: SIZES.touchTarget, paddingHorizontal: SPACING.md, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  outline: { borderWidth: 1 },
  btnText: { ...TYPOGRAPHY.label },
});
