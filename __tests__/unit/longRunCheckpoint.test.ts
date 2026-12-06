import { digestText } from '../../src/workflows/longText';
import { remainingDocumentMinutes } from '../../src/longrun/format';
import type { LongJob } from '../../src/longrun/types';

it('resumes a document at its next unfinished part and invalidates notes if the source changes', async () => {
  const saved = new Map<string, string>();
  const checkpoint = { read: async (key: string) => saved.get(key), write: async (key: string, note: string) => { saved.set(key, note); } };
  const source = ('Annual report. Sales were 120 dollars. Costs were 80 dollars.\n\n').repeat(15);
  const answer = 'Sales were 120 dollars.';
  const first = jest.fn().mockResolvedValueOnce(answer).mockRejectedValueOnce(new Error('paused'));
  await expect(digestText('Summarize', source, { budget: 400, ask: first, checkpoint })).rejects.toThrow('paused');
  expect(saved.size).toBe(1);
  const resume = jest.fn(async () => answer);
  await digestText('Summarize', source, { budget: 400, ask: resume, checkpoint });
  expect(resume).toHaveBeenCalled();
  expect(resume.mock.calls[0]).toEqual(expect.arrayContaining([expect.stringContaining('Part 2 of')]));
  const changed = jest.fn(async () => answer);
  await digestText('Summarize', `${source  }Changed source.`, { budget: 400, ask: changed, checkpoint });
  expect(changed.mock.calls[0]).toEqual(expect.arrayContaining([expect.stringContaining('Part 1 of')]));
});

it('reports a document estimate only after two measured successful attempts', () => {
  const units = Array.from({ length: 4 }, (_, i) => ({ id: String(i), name: String(i), path: '/x', chars: 100 }));
  const job: LongJob = { id: 'a', instruction: 'Read', units, results: { '0': { summary: 'a', elapsedMs: 60000 }, '1': { summary: 'b', elapsedMs: 120000 } }, status: 'running', posted: [], conversationId: 'c', progressMessageId: 'p', startedAt: 0 };
  expect(remainingDocumentMinutes(job)).toBe(3);
  expect(remainingDocumentMinutes({ ...job, status: 'paused' })).toBeNull();
  expect(remainingDocumentMinutes({ ...job, results: { '0': job.results['0'] } })).toBeNull();
});
