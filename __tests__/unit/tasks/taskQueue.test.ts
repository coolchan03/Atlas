import { createQueue, runQueue, type TaskOutcome } from '../../../src/tasks/taskQueue';

describe('a task queue runs tasks in order and stops a task at its attempt limit', () => {
  it('a task that fails twice stops at the limit, and the next task still runs', async () => {
    const queue = createQueue([{ id: 'flaky', maxAttempts: 2 }, { id: 'after' }]);
    const ran: string[] = [];
    const work = async (t: { id: string }): Promise<TaskOutcome> => {
      ran.push(t.id);
      return t.id === 'flaky' ? { kind: 'failed', error: 'network down' } : { kind: 'done' };
    };

    const result = await runQueue(queue, work);

    expect(ran).toEqual(['flaky', 'flaky', 'after']);
    expect(result.tasks.map((t) => [t.id, t.status, t.attempts])).toEqual([
      ['flaky', 'failed', 2],
      ['after', 'done', 1],
    ]);
  });
});
