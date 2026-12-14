import { pendingRoleAlerts } from '../../../src/roles/roleAlerts';
import type { RoleRunState } from '../../../src/roles/roleRunner';

const state = (tasks: RoleRunState['queue']['tasks'], running: boolean, stopReason: string | null = null): RoleRunState => ({
  profile: { id: 'writer', name: 'Writer', limits: {} as never, tools: ['x'] },
  goals: {}, results: {}, queue: { tasks }, usage: { elapsedMs: 0, actions: 0, spendCents: 0, stopped: false }, running, stopReason,
});

describe('role hand-off notices', () => {
  it('tells the person once about a question', () => {
    const s = state([{ id: 't1', status: 'waiting', attempts: 1, maxAttempts: 3, question: 'Which title?' }], true);
    const first = pendingRoleAlerts(s, true, new Set());
    expect(first).toHaveLength(1);
    expect(first[0]).toMatchObject({ title: 'Atlas: Writer', body: 'Needs your answer: Which title?' });
    expect(pendingRoleAlerts(s, true, new Set([first[0].key]))).toHaveLength(0);
  });

  it('says when the list is finished, or why it stopped, only as the role stops', () => {
    const done = state([{ id: 't1', status: 'done', attempts: 1, maxAttempts: 3 }], false);
    expect(pendingRoleAlerts(done, true, new Set())[0].body).toBe('Finished all 1 tasks.');
    expect(pendingRoleAlerts(done, false, new Set())).toHaveLength(0);
    const limit = state([{ id: 't1', status: 'pending', attempts: 0, maxAttempts: 3 }], false, 'Time limit reached.');
    expect(pendingRoleAlerts(limit, true, new Set())[0].body).toBe('Time limit reached.');
  });
});
