import { createQueue, runQueue, type QueueTask, type TaskOutcome } from '../../../src/tasks/taskQueue';
import { answerTask, waitingQuestions } from '../../../src/tasks/handoff';

describe('a task that needs a decision waits, then resumes with the answer', () => {
  it('a waiting task resumes with the answer', async () => {
    let queue = createQueue([{ id: 'draft' }, { id: 'send-later' }]);
    const seen: (string | undefined)[] = [];
    const work = async (t: QueueTask): Promise<TaskOutcome> => {
      if (t.id !== 'draft') return { kind: 'done' };
      seen.push(t.answer);
      return t.answer ? { kind: 'done' } : { kind: 'ask', question: 'Formal or friendly tone?' };
    };

    queue = await runQueue(queue, work);
    expect(waitingQuestions(queue)).toEqual([{ id: 'draft', question: 'Formal or friendly tone?' }]);
    expect(queue.tasks.find((t) => t.id === 'send-later')?.status).toBe('done');

    queue = answerTask(queue, 'draft', '  formal  ');
    queue = await runQueue(queue, work);

    expect(seen).toEqual([undefined, 'formal']);
    expect(queue.tasks.find((t) => t.id === 'draft')?.status).toBe('done');
    expect(waitingQuestions(queue)).toEqual([]);
  });
});
