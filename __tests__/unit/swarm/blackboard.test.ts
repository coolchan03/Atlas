import { SwarmBlackboard } from '../../../src/swarm/blackboard';
import { SwarmMemoryError } from '../../../src/swarm/errors';

const base = { namespace: 'shared', key: 'fact', ownerId: 'agent-a', taskId: 'task-a', agentId: 'agent-a', at: 1000 };

it('stores namespaced entries with provenance and isolates reads', () => {
  const board = new SwarmBlackboard();
  const value = { items: [1, 2] };
  board.write({ ...base, value });
  value.items.push(3);
  const saved = board.read('shared', 'fact');
  expect(saved).toMatchObject({ namespace: 'shared', key: 'fact', value: { items: [1, 2] }, ownerId: 'agent-a', provenance: { agentId: 'agent-a', taskId: 'task-a', at: 1000 } });
  (saved?.value as { items: number[] }).items.push(9);
  expect(board.read('shared', 'fact')?.value).toEqual({ items: [1, 2] });
  expect(board.read('other', 'fact')).toBeUndefined();
  board.write({ ...base, namespace: 'other', key: 'fact', value: 'separate' });
  expect(board.list('shared')).toHaveLength(1);
  expect(board.namespaces()).toEqual(['other', 'shared']);
});

it('refuses overwrites from another owner and validates names', () => {
  const board = new SwarmBlackboard();
  board.write({ ...base, value: 1 });
  expect(() => board.write({ ...base, ownerId: 'agent-b', value: 2 })).toThrow(SwarmMemoryError);
  expect(() => board.write({ ...base, namespace: 'bad namespace', value: 1 })).toThrow(/Invalid memory/);
  expect(() => board.write({ ...base, key: '', value: 1 })).toThrow(/Invalid memory/);
  board.write({ ...base, value: 2 });
  expect(board.read('shared', 'fact')?.value).toBe(2);
});

it('restores entries and keeps provenance', () => {
  const board = new SwarmBlackboard();
  board.write({ ...base, value: 'x' });
  const copy = board.list();
  const next = new SwarmBlackboard();
  next.restore(copy);
  expect(next.read('shared', 'fact')).toEqual(copy[0]);
  expect(next.size).toBe(1);
});
