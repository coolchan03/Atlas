/**
 * Work center (audit H07): every queued, running, waiting, blocked, failed and finished task in one list,
 * across chat turns, goals, long runs, teams, roles and device tasks. Each row shows its owner, checkpoint,
 * phase-aware progress, completion proof and controls. Panels below cover approvals, artifacts, capability
 * and privacy state, model suitability, offline recovery and reply pause with context budget.
 */
import React, { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ScreenHeader } from '../components/ScreenHeader';
import { EmptyState } from '../components/EmptyState';
import { useTheme } from '../theme';
import { SPACING, TYPOGRAPHY } from '../constants';
import { ensureExecutionLedger, useExecutionLedger } from '../execution';
import { useRoleRunState } from '../roles/roleStore';
import { useTasks } from '../tasks/taskRegistry';
import { useTeamStore } from '../teams/store';
import { isTeamRunRunning } from '../teams/runner';
import { aggregateWorkItems, filterWorkItems, workCounts } from './aggregate';
import { runWorkItemAction } from './actions';
import { WorkItemCard } from './WorkItemCard';
import { ApprovalsPanel } from './ApprovalsPanel';
import { ArtifactCenterPanel } from './ArtifactCenterPanel';
import { CapabilityPanel } from './CapabilityPanel';
import { ModelSuitabilityPanel } from './ModelSuitabilityPanel';
import { OfflineRecoveryPanel } from './OfflineRecoveryPanel';
import { ReplyControlPanel } from './ReplyControlPanel';
import type { WorkActionKind, WorkFilter, WorkItem } from './types';

const FILTERS: Array<{ id: WorkFilter; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'waiting_approval', label: 'Waiting' },
  { id: 'blocked', label: 'Blocked' },
  { id: 'failed', label: 'Failed' },
  { id: 'done', label: 'Done' },
];

export const WorkCenterScreen: React.FC = () => {
  const { colors } = useTheme();
  const jobs = useExecutionLedger((state) => state.jobs);
  const teams = useTeamStore((state) => state.teams);
  const teamRuns = useTeamStore((state) => state.runs);
  const roleState = useRoleRunState((state) => state.state);
  const tasks = useTasks((state) => state.tasks);
  const [filter, setFilter] = useState<WorkFilter>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  useEffect(() => {
    if (!useExecutionLedger.getState().ready) void ensureExecutionLedger().catch(() => undefined);
  }, []);

  const activeTeamIds = teams.filter((team) => isTeamRunRunning(team.id)).map((team) => team.id);
  const items = aggregateWorkItems({ jobs, teams, teamRuns, activeTeamIds, roleState, tasks });
  const counts = workCounts(items);
  const shown = filterWorkItems(items, filter);

  const onAction = async (item: WorkItem, kind: WorkActionKind) => {
    setBusyKey(`${item.id}-${kind}`);
    setNote(null);
    try {
      const outcome = await runWorkItemAction(item, kind);
      if (outcome.note) setNote(outcome.note);
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'The action did not finish.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <SafeAreaView style={[styles.fill, { backgroundColor: colors.background }]} edges={['top', 'bottom']} testID="work-center-screen">
      <ScreenHeader title="Work center" />
      <ScrollView contentContainerStyle={styles.body}>
        <Text style={[styles.intro, { color: colors.textSecondary }]}>
          Current tasks, results and approvals in one list. Open Advanced details for reply controls, artifacts and model diagnostics.
        </Text>
        <View style={styles.filters} testID="work-filters">
          {FILTERS.map((entry) => {
            const selected = filter === entry.id;
            return (
              <TouchableOpacity
                key={entry.id}
                onPress={() => setFilter(entry.id)}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                accessibilityLabel={`${entry.label}: ${counts[entry.id]}`}
                testID={`work-filter-${entry.id}`}
                style={[styles.filter, { borderColor: selected ? colors.primary : colors.border, backgroundColor: colors.surface }]}
              >
                <Text style={[styles.meta, { color: selected ? colors.primary : colors.textSecondary }]}>{entry.label} {counts[entry.id]}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
        {!!note && <Text style={[styles.note, { color: colors.textSecondary }]} testID="workcenter-note">{note}</Text>}
        {shown.length === 0 && items.length === 0 && (
          <EmptyState icon="activity" title="No work yet" body="Running, waiting, blocked, failed and finished tasks from chats, goals, long runs, teams, roles and device jobs appear here." testID="work-empty" />
        )}
        {shown.length === 0 && items.length > 0 && (
          <Text style={[styles.intro, { color: colors.textMuted }]} testID="work-filter-empty">No work in this status right now.</Text>
        )}
        {shown.map((item) => (
          <WorkItemCard key={item.id} item={item} busyKey={busyKey} onAction={(target, kind) => { void onAction(target, kind); }} />
        ))}
        <ApprovalsPanel />
        <View style={styles.advancedBlock}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel={advancedOpen ? 'Hide advanced details' : 'Show advanced details'}
            accessibilityState={{ expanded: advancedOpen }}
            testID="work-advanced-toggle"
            onPress={() => setAdvancedOpen((open) => !open)}
            style={[styles.advancedToggle, { borderColor: colors.border, backgroundColor: colors.surface }]}
          >
            <Text style={[styles.advancedTitle, { color: colors.text }]}>Advanced details</Text>
            <Text style={[styles.meta, { color: colors.primary }]}>{advancedOpen ? 'Hide' : 'Show'}</Text>
          </TouchableOpacity>
          {advancedOpen && (
            <View style={styles.advancedPanel} testID="work-advanced-panel">
              <ReplyControlPanel />
              <ArtifactCenterPanel items={items} />
              <CapabilityPanel />
              <ModelSuitabilityPanel />
              <OfflineRecoveryPanel />
            </View>
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  body: { padding: SPACING.lg, gap: SPACING.md },
  intro: { ...TYPOGRAPHY.bodySmall },
  meta: { ...TYPOGRAPHY.meta },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  filter: { borderWidth: 1, borderRadius: 6, paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs, minHeight: 36, justifyContent: 'center' },
  note: { ...TYPOGRAPHY.bodySmall },
  advancedBlock: { gap: SPACING.md },
  advancedToggle: { minHeight: 44, borderWidth: 1, borderRadius: 8, paddingHorizontal: SPACING.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.sm },
  advancedTitle: { ...TYPOGRAPHY.h3 },
  advancedPanel: { gap: SPACING.md },
});
