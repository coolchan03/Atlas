/** Store subscriptions shared by the persistent Work indicator and its task drawer (L33). */
import { useEffect, useMemo } from 'react';
import { ensureExecutionLedger, useExecutionLedger } from '../execution';
import { useRoleRunState } from '../roles/roleStore';
import { useTasks } from '../tasks/taskRegistry';
import { useTeamStore } from '../teams/store';
import { isTeamRunRunning } from '../teams/runner';
import { useToolApprovalRequests } from '../services/tools/toolApprovalRequests';
import { aggregateWorkItems } from './aggregate';
import { hasWorkOverview, workOverviewCounts, workOverviewSummary } from './overview';

/** Live work items, counts and pending approval prompts from the same stores the Work center uses. */
export function useWorkOverview(hideChatId?: string | null) {
  const jobs = useExecutionLedger((state) => state.jobs);
  const ready = useExecutionLedger((state) => state.ready);
  const teams = useTeamStore((state) => state.teams);
  const teamRuns = useTeamStore((state) => state.runs);
  const roleState = useRoleRunState((state) => state.state);
  const tasks = useTasks((state) => state.tasks);
  const pending = useToolApprovalRequests((state) => state.pending);

  useEffect(() => {
    if (!ready) void ensureExecutionLedger().catch(() => undefined);
  }, [ready]);

  const activeTeamIds = useMemo(
    () => teams.filter((team) => isTeamRunRunning(team.id)).map((team) => team.id),
    [teams],
  );
  const items = useMemo(
    () => aggregateWorkItems({ jobs, teams, teamRuns, activeTeamIds, roleState, tasks })
      // The open chat already shows its own progress, so its work is not repeated above it.
      .filter((item) => !hideChatId || item.chatId !== hideChatId),
    [jobs, teams, teamRuns, activeTeamIds, roleState, tasks, hideChatId],
  );
  const counts = useMemo(() => workOverviewCounts(items, pending.length), [items, pending.length]);
  const summary = useMemo(() => workOverviewSummary(counts), [counts]);
  return { items, counts, pending, summary, visible: hasWorkOverview(counts) };
}
