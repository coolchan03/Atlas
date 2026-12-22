/**
 * Writing a whole book: every stage runs in order, each finished stage is saved as a project document, a pause carries on without redoing
 * work, and the overnight plan runs it as a step. Fakes sit at the device boundary: the model call and the project document store.
 */
import { pauseBook, runBook, useBookRuns } from '../../../src/book/bookRun';
import { completeSmallTask } from '../../../src/services/engines';
import { runOvernight } from '../../../src/overnight/overnight';
import { overnightActions, planSteps } from '../../../src/overnight/actions';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
const saved: Record<string, string> = {};
jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(async (n: { name: string; text: string }) => { saved[n.name] = n.text; }) },
}));

const reply = (prompt: string): string => (/Write an outline/.test(prompt) || /Write the outline/.test(prompt) ? '1. First\n2. Second' : `text for: ${prompt.slice(0, 20)}`);

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(saved).forEach((k) => delete saved[k]);
  useBookRuns.setState({ runs: [] });
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => reply(m[0].content));
});

const newRun = (bible?: string) => useBookRuns.getState().add({ projectId: 'p1', title: 'My book', premise: 'A ship in a storm', bible });
const run = (id: string) => useBookRuns.getState().runs.find((r) => r.id === id)!;

it('writes every stage for every chapter, saves each stage and publishes the final text', async () => {
  const id = newRun();
  expect(await runBook(id)).toBe('done');

  // bible + outline + 8 per-chapter stages x 2 chapters
  expect(completeSmallTask).toHaveBeenCalledTimes(2 + 8 * 2);
  expect(run(id).chapters).toEqual(['First', 'Second']);
  expect(Object.keys(saved)).toEqual(expect.arrayContaining(['Book - 1 Story bible.md', 'Book - 2 Outline.md', 'Book - 6 Final copy.md', 'Book - Published.md']));
  expect(saved['Book - Published.md']).toMatch(/# My book/);
  expect(saved['Book - Published.md']).toMatch(/## Chapter 2: Second/);
});

it('starts from an existing story bible at the outline stage without writing a new bible', async () => {
  const bible = '# Story bible\n\n## Characters\n\nMara keeps the lighthouse.';
  const id = newRun(bible);
  expect(run(id).stage).toBe(1);
  expect(run(id).texts.bible).toEqual([bible]);
  expect(await runBook(id)).toBe('done');
  // outline + 8 per-chapter stages x 2 chapters; the bible stage is skipped
  expect(completeSmallTask).toHaveBeenCalledTimes(1 + 8 * 2);
  const firstPrompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(firstPrompt).toMatch(/Write the outline/);
  expect(firstPrompt).toContain('Mara keeps the lighthouse.');
  expect(saved['Book - 1 Story bible.md']).toBeUndefined();
});

it('carries on after a pause without writing finished chapters again', async () => {
  const id = newRun();
  let calls = 0;
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => { calls += 1; if (calls === 4) pauseBook(id); return reply(m[0].content); });

  expect(await runBook(id)).toBe('paused');
  const doneBefore = (completeSmallTask as jest.Mock).mock.calls.length;
  expect(run(id).status).toBe('paused');

  expect(await runBook(id)).toBe('done');
  expect(completeSmallTask).toHaveBeenCalledTimes(2 + 8 * 2);
  expect(doneBefore).toBeLessThan(2 + 8 * 2);
});

it('fails with a reason when the outline has no chapter list, and keeps the work so far', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Just some prose, no list.');
  const id = newRun();
  expect(await runBook(id)).toBe('failed');
  expect(run(id).error).toMatch(/outline has no chapter list/);
  expect(run(id).texts.bible).toHaveLength(1);
});

it('tries again when the model is busy, so one busy moment does not stop an overnight book', async () => {
  const id = newRun();
  (completeSmallTask as jest.Mock)
    .mockRejectedValueOnce(new Error('The model is busy writing a chat answer. The book continues when it is free.'))
    .mockImplementation(async (m: Array<{ content: string }>) => reply(m[0].content));

  expect(await runBook(id, { retryDelayMs: 0 })).toBe('done');
  expect(run(id).status).toBe('done');
});

it('writes a one-chapter short story and gives its length to the outline and prose prompts', async () => {
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => (/Write the outline/.test(m[0].content) ? '1. Only Chapter' : 'short text'));
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'Tiny Tale', premise: 'A small adventure', length: 'short' });
  expect(await runBook(id, { retries: 0, retryDelayMs: 0 })).toBe('done');
  const prompts = (completeSmallTask as jest.Mock).mock.calls.map((c: Array<Array<{ content: string }>>) => c[0][0].content);
  expect(prompts[1]).toContain('Between 1 and 3 chapters');
  expect(prompts[1]).toContain('2,000 to 7,500 words');
  expect(prompts.some((p: string) => /Target length for this chapter: about 2500 words/.test(p))).toBe(true);
  expect(run(id).chapters).toEqual(['Only Chapter']);
  expect(saved['Book - Published.md']).toContain('## Chapter 1: Only Chapter');
});

it('trims chapters to the maximum for the chosen story length', async () => {
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => (/Write the outline/.test(m[0].content) ? '1. A\n2. B\n3. C\n4. D\n5. E' : 'text'));
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'Tiny Tale', premise: 'A small adventure', length: 'short' });
  expect(await runBook(id, { retries: 0, retryDelayMs: 0 })).toBe('done');
  expect(run(id).chapters).toEqual(['A', 'B', 'C']);
});

it('runs as a step of the overnight plan', async () => {
  const id = newRun();
  const steps = planSteps([{ kind: 'book', runId: id }]);
  expect(steps).toHaveLength(1);
  expect(steps[0].label).toBe('Book: My book');

  await runOvernight(steps, overnightActions);

  expect(run(id).status).toBe('done');
});
