import { createQueue, runQueue, type TaskOutcome } from '../../../src/tasks/taskQueue';
import { roleNotices } from '../../../src/tasks/roleNotices';

describe('the person hears about a task only when it needs them or has stopped', () => {
  it('one notice for a waiting task and one for a stopped task, none for done work', async () => {
    const work = async (t: { id: string }): Promise<TaskOutcome> => {
      if (t.id === 'ask') return { kind: 'ask', question: 'Which branch?' };
      if (t.id === 'broken') return { kind: 'failed', error: 'timeout' };
      return { kind: 'done' };
    };
    const queue = await runQueue(createQueue([{ id: 'ask' }, { id: 'broken', maxAttempts: 1 }, { id: 'ok' }]), work);
    expect(roleNotices(queue).map((n) => n.text)).toEqual([
      'Needs your answer: Which branch?',
      'Stopped after 1 try: timeout',
    ]);
  });
});
