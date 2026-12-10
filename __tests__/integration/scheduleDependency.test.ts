import { useSchedule } from '../../src/schedule/store';
import { dependencyBlock } from '../../src/schedule/dependencies';

const fields = { name: 'Task', prompt: 'Do work', kind: 'prompt' as const, repeat: 'daily' as const, hour: 8, minute: 0 };

beforeEach(() => useSchedule.setState({ tasks: [] }));

it('links a task without replaying an already completed occurrence, and rejects cycles', () => {
  const store = useSchedule.getState();
  const parent = store.add(fields);
  store.update(parent, { lastRunAt: 100 });
  const child = store.add({ ...fields, afterTaskId: parent });
  const get = () => useSchedule.getState().tasks;
  const check = () => dependencyBlock(get().find(t => t.id === child)!, get());
  expect(check()).toMatch(/Waiting/);
  store.update(parent, { lastRunAt: 200 });
  expect(check()).toBeUndefined();
  expect(() => store.update(parent, { afterTaskId: child })).toThrow(/Invalid/);
  store.update(child, { lastDependencyRunAt: 200 });
  expect(check()).toMatch(/Waiting/);
  store.remove(parent);
  expect(check()).toMatch(/invalid/i);
  store.update(child, { afterTaskId: undefined });
  expect(check()).toBeUndefined();
});
