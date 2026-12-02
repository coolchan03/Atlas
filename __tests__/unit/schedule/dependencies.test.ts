import { dependencyBlock, dependencyChoice } from '../../../src/schedule/dependencies';
import type { ScheduledTask } from '../../../src/schedule/store';

const task = (id: string, fields: Partial<ScheduledTask> = {}): ScheduledTask => ({
  id, name: id, kind: 'prompt', prompt: 'work', repeat: 'daily', hour: 8, minute: 0,
  createdAt: 1, enabled: true, ...fields,
});

it('requires a new successful prerequisite run and consumes it only after a successful child run', () => {
  const parent = task('parent', { lastRunAt: 500 });
  const child = task('child', { afterTaskId: parent.id, lastDependencyRunAt: 500 });
  expect(dependencyBlock(child, [parent, child])).toMatch(/Waiting/);
  expect(dependencyBlock(child, [{ ...parent, lastRunAt: 501 }, child])).toBeUndefined();
  expect(dependencyBlock({ ...child, lastDependencyRunAt: 501 }, [{ ...parent, lastRunAt: 501 }])).toMatch(/Waiting/);
});

it('rejects self-links, missing tasks, transitive cycles and malformed timestamps', () => {
  const a = task('a', { afterTaskId: 'b' });
  const b = task('b', { afterTaskId: 'c' });
  const c = task('c', { afterTaskId: 'a' });
  expect(dependencyChoice('a', 'a', [a])).toBe(false);
  expect(dependencyChoice('a', 'missing', [a])).toBe(false);
  expect(dependencyBlock(a, [a, b, c])).toMatch(/invalid/i);
  expect(dependencyChoice('a', 'b', [a, b, c])).toBe(false);
  expect(dependencyBlock(a, [a, task('b', { lastRunAt: NaN })])).toMatch(/Waiting/);
  expect(dependencyBlock(a, [a])).toMatch(/invalid/i);
});

it('leaves independent tasks unchanged', () => {
  expect(dependencyBlock(task('a'), [])).toBeUndefined();
});
