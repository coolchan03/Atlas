/** Duplicate agent cleanup: active duplicates, archived copies, identical sync forks and unresolved forks. */
import type { Agent } from '../../../src/agents/agentTypes';
import { agentFingerprint, findAgentCleanupPlan, isConflictFork, mergeAgentCopies } from '../../../src/agents/agentCleanup';

const at = '2026-01-01T00:00:00.000Z';
const make = (over: Partial<Agent> & { id: string }): Agent => ({
  name: 'Accountant', description: 'Keeps books', systemPrompt: 'Keep the books exact.',
  createdAt: at, updatedAt: at, ...over,
});

describe('findAgentCleanupPlan', () => {
  it('keeps the oldest active duplicate, merges its facts and lists the removed copy', () => {
    const older = make({
      id: 'acc-a', createdAt: '2026-01-01T00:00:00.000Z',
      memoryRecords: [{ id: 'm1', agentId: 'acc-a', text: 'Use cash basis', provenance: 'user', createdAt: at, updatedAt: at, approved: true, sync: true }],
    });
    const newer = make({ id: 'acc-b', createdAt: '2026-02-01T00:00:00.000Z', memories: ['Use cash basis', 'VAT is quarterly'] });
    const plan = findAgentCleanupPlan([newer, older], {});
    expect(plan.agents.map((agent) => agent.id)).toEqual(['acc-a']);
    expect(plan.summary.duplicateActiveIds).toEqual(['acc-b']);
    expect(plan.summary.mergedInto['acc-b']).toBe('acc-a');
    expect(plan.summary.changed).toBe(true);
    expect(plan.agents[0].memories).toEqual(['Use cash basis', 'VAT is quarterly']);
    expect(plan.agents[0].memoryRecords?.every((record) => record.agentId === 'acc-a')).toBe(true);
  });

  it('removes an identical sync conflict fork and reports a different one for review', () => {
    const base = make({ id: 'accountant' });
    const sameFork = make({ id: 'accountant-peer-ab12cd', name: 'Accountant (sync conflict)', createdAt: '2026-03-01T00:00:00.000Z' });
    const identical = findAgentCleanupPlan([base, sameFork], {});
    expect(identical.agents.map((agent) => agent.id)).toEqual(['accountant']);
    expect(identical.summary.duplicateActiveIds).toEqual(['accountant-peer-ab12cd']);
    expect(identical.summary.unresolvedConflicts).toEqual([]);
    expect(isConflictFork(sameFork)).toBe(true);
    expect(agentFingerprint(base)).toBe(agentFingerprint(sameFork));

    const differentFork = make({ id: 'accountant-peer-ff99', name: 'Accountant (sync conflict)', systemPrompt: 'A different set of rules.' });
    const differing = findAgentCleanupPlan([base, differentFork], {});
    expect(differing.agents.map((agent) => agent.id)).toEqual(['accountant', 'accountant-peer-ff99']);
    expect(differing.summary.duplicateActiveIds).toEqual([]);
    expect(differing.summary.unresolvedConflicts).toEqual(['accountant-peer-ff99']);
    expect(differing.summary.changed).toBe(false);
  });

  it('removes archived copies that match an active agent and moves their facts to it', () => {
    const active = make({ id: 'accountant' });
    const oldCopy = make({ id: 'accountant-old', memories: ['Archived fact'] });
    const plan = findAgentCleanupPlan([active], { 'accountant-old': oldCopy });
    expect(plan.agents[0].memories).toContain('Archived fact');
    expect(Object.keys(plan.archivedAgents)).toEqual([]);
    expect(plan.summary.removedArchivedIds).toEqual(['accountant-old']);
    expect(plan.summary.mergedInto['accountant-old']).toBe('accountant');
    expect(plan.summary.changed).toBe(true);
  });

  it('keeps one of two matching archived copies and merges their facts', () => {
    const first = make({ id: 'prev-a', createdAt: '2026-01-01T00:00:00.000Z', memories: ['First fact'] });
    const second = make({ id: 'prev-b', createdAt: '2026-02-01T00:00:00.000Z', memories: ['Second fact'] });
    const plan = findAgentCleanupPlan([], { 'prev-b': second, 'prev-a': first });
    expect(Object.keys(plan.archivedAgents)).toEqual(['prev-a']);
    expect(plan.archivedAgents['prev-a'].memories).toEqual(['First fact', 'Second fact']);
    expect(plan.summary.removedArchivedIds).toEqual(['prev-b']);
    expect(plan.summary.mergedInto['prev-b']).toBe('prev-a');
  });

  it('keeps agents that differ only in model settings and flags a sync fork that changed settings', () => {
    const plain = make({ id: 'plain', temperature: 0.2 });
    const warmer = make({ id: 'warmer', temperature: 0.9 });
    const separate = findAgentCleanupPlan([plain, warmer], {});
    expect(separate.agents.map((agent) => agent.id)).toEqual(['plain', 'warmer']);
    expect(separate.summary.duplicateActiveIds).toEqual([]);
    const fork = make({ id: 'plain-peer-aa11', name: 'Accountant (sync conflict)', temperature: 0.9, createdAt: '2026-03-01T00:00:00.000Z' });
    const conflict = findAgentCleanupPlan([plain, fork], {});
    expect(conflict.agents.map((agent) => agent.id)).toEqual(['plain', 'plain-peer-aa11']);
    expect(conflict.summary.unresolvedConflicts).toEqual(['plain-peer-aa11']);
  });

  it('merges two entries that share an id without losing facts, and leaves different agents alone', () => {
    const one = make({ id: 'same', memoryRecords: [{ id: 'a', agentId: 'same', text: 'One', provenance: 'user', createdAt: at, updatedAt: at, approved: true, sync: true }] });
    const two = make({ id: 'same', memories: ['Two'] });
    const merged = findAgentCleanupPlan([one, two], {});
    expect(merged.agents).toHaveLength(1);
    expect(merged.agents[0].memories).toEqual(['One', 'Two']);
    expect(merged.summary.changed).toBe(true);

    const solo = findAgentCleanupPlan([make({ id: 'solo' })], {});
    expect(solo.summary.changed).toBe(false);
    expect(solo.summary.unresolvedConflicts).toEqual([]);
    const other = make({ id: 'other', name: 'Other agent', systemPrompt: 'Different work.' });
    const untouched = findAgentCleanupPlan([make({ id: 'solo' }), other], {});
    expect(untouched.agents.map((agent) => agent.id)).toEqual(['solo', 'other']);
  });
});

describe('mergeAgentCopies', () => {
  it('keeps the favorite flag and appends new lesson lines only', () => {
    const keeper = make({ id: 'k', favorite: false, lessons: 'Line one\nLine two' });
    const duplicate = make({ id: 'd', favorite: true, lessons: 'Line two\nLine three' });
    const merged = mergeAgentCopies(keeper, duplicate);
    expect(merged.favorite).toBe(true);
    expect(merged.lessons).toBe('Line one\nLine two\nLine three');
    expect(merged.id).toBe('k');
  });
});
