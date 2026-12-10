import { longRunProgress, progressText } from '../../src/longrun/format';
import type { LongJob } from '../../src/longrun/types';

it('reports document and closing-pass progress without hiding failures', () => {
  const job: LongJob = {
    id: 'run', instruction: 'Read', units: [{ id: 'a', name: 'A', path: '/a', chars: 10 }, { id: 'b', name: 'B', path: '/b', chars: 10 }],
    results: { a: { error: 'Unreadable' } }, posted: [], status: 'running',
    conversationId: 'chat', progressMessageId: 'msg', startedAt: 0, activity: 'AI reading B',
    closingPasses: ['overview'],
  };
  expect(longRunProgress(job)).toEqual({ total: 2, completed: 1, failed: 1, remaining: 1, closingRemaining: 2 });
  expect(progressText(job)).toContain('Current step: AI reading B');
  expect(progressText(job)).toContain('Remaining: 1 documents; 2 closing checks.');
  expect(longRunProgress({ ...job, status: 'done' }).closingRemaining).toBe(0);
});
