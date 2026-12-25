/** Compact counts for the persistent Work indicator (final candidate audit L33). Pure. */
import type { WorkItem } from './types';

export interface WorkOverviewCounts {
  total: number;
  running: number;
  waitingApproval: number;
  failed: number;
  blocked: number;
  done: number;
}

/** Counts from the aggregated work list plus prompts that are waiting for an answer right now. */
export function workOverviewCounts(items: WorkItem[], pendingApprovalCount = 0): WorkOverviewCounts {
  const running = items.filter((item) => item.status === 'running' || item.status === 'queued').length;
  const waiting = items.filter((item) => item.status === 'waiting_approval').length;
  return {
    total: items.length,
    running,
    waitingApproval: Math.max(waiting, pendingApprovalCount),
    failed: items.filter((item) => item.status === 'failed').length,
    blocked: items.filter((item) => item.status === 'blocked').length,
    done: items.filter((item) => item.status === 'done').length,
  };
}

/** True when the indicator has something useful to show: work that needs attention now, not old finished results. */
export function hasWorkOverview(counts: WorkOverviewCounts): boolean {
  return counts.running > 0 || counts.waitingApproval > 0 || counts.failed > 0 || counts.blocked > 0;
}

/** Compact plain words for the bar, with real numbers only. Finished results stay in the Work center. */
export function workOverviewSummary(counts: WorkOverviewCounts): string {
  const parts: string[] = [];
  if (counts.running > 0) parts.push(`Running ${counts.running}`);
  if (counts.waitingApproval > 0) parts.push(`Needs approval ${counts.waitingApproval}`);
  if (counts.failed > 0) parts.push(`Failed ${counts.failed}`);
  if (counts.blocked > 0) parts.push(`Blocked ${counts.blocked}`);
  return parts.length ? parts.join(' · ') : 'No work yet';
}
