/** Compact Work indicator counts and text (final candidate audit L33). Pure. */
import { makeJob } from '../../../src/execution/ledgerCore';
import { aggregateWorkItems } from '../../../src/workcenter/aggregate';
import { hasWorkOverview, workOverviewCounts, workOverviewSummary } from '../../../src/workcenter/overview';
import type { Task } from '../../../src/tasks/taskRegistry';

const NOW = 2_000_000;

function job(id: string, status: 'running' | 'waiting_approval' | 'failed' | 'blocked' | 'done' | 'paused', artifact?: string) {
  const item = makeJob({ id, kind: 'goal', title: `Task ${id}` }, NOW - 10_000);
  return { ...item, status, updatedAt: NOW - 1000, ...(artifact ? { artifact } : {}) };
}

const task: Task = { id: 't1', type: 'index', title: 'Index files', status: 'queued', startedAt: NOW - 2000, updatedAt: NOW - 1000 };

describe('work overview for the persistent indicator', () => {
  it('counts running, waiting, failed, blocked, done and pending approvals', () => {
    const items = aggregateWorkItems({
      jobs: [job('r', 'running'), job('w', 'waiting_approval'), job('f', 'failed'), job('b', 'blocked'), job('d', 'done', 'Report.md')],
      tasks: [task],
      now: NOW,
    });
    const counts = workOverviewCounts(items, 1);
    expect(counts).toEqual({ total: 6, running: 2, waitingApproval: 1, failed: 1, blocked: 1, done: 1 });
    expect(hasWorkOverview(counts)).toBe(true);
    expect(workOverviewSummary(counts)).toBe('Running 2 · Needs approval 1 · Failed 1 · Blocked 1');
  });

  it('hides when only finished results remain, and keeps them in the Work center', () => {
    const items = aggregateWorkItems({ jobs: [job('d', 'done', 'Report.md')], tasks: [], now: NOW });
    const counts = workOverviewCounts(items, 0);
    expect(counts.done).toBe(1);
    expect(hasWorkOverview(counts)).toBe(false);
    expect(workOverviewSummary(counts)).toBe('No work yet');
  });

  it('shows an approval prompt even when the ledger has no task rows yet', () => {
    const counts = workOverviewCounts([], 2);
    expect(counts).toMatchObject({ total: 0, waitingApproval: 2 });
    expect(hasWorkOverview(counts)).toBe(true);
    expect(workOverviewSummary(counts)).toBe('Needs approval 2');
  });

  it('hides when there is no work and no pending approval', () => {
    const counts = workOverviewCounts([], 0);
    expect(hasWorkOverview(counts)).toBe(false);
    expect(workOverviewSummary(counts)).toBe('No work yet');
  });
});
