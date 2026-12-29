/** Book generation removes model reasoning wrappers before saving any stage or the published story. */
import { runBook, useBookRuns } from '../../../src/book/bookRun';
import { completeSmallTask } from '../../../src/services/engines';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
const saved: Record<string, string> = {};
jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(async (n: { name: string; text: string }) => { saved[n.name] = n.text; }) },
}));

const reply = (prompt: string): string => {
  if (/Write the outline/.test(prompt)) return '\x3cthink\x3e\nplan the outline\n\x3c/think\x3e\n1. Only Chapter';
  return '\x3cthink\x3e\nprivate chain of thought\n\x3c/think\x3e\nMara kept the ledger.\n\nShe rowed out at dawn. \x3cthink\x3eunfinished reasoning';
};

beforeEach(() => {
  jest.clearAllMocks();
  Object.keys(saved).forEach((key) => delete saved[key]);
  useBookRuns.setState({ runs: [] });
  (completeSmallTask as jest.Mock).mockImplementation(async (messages: Array<{ content: string }>) => reply(messages[0].content));
});

it('stores clean chapters and a clean published book even when the model emits thinking wrappers', async () => {
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'The Ledger', premise: 'A harbor story' });
  await expect(runBook(id, { retries: 0, retryDelayMs: 0 })).resolves.toBe('done');
  const run = useBookRuns.getState().runs.find((item) => item.id === id)!;
  expect(JSON.stringify(run.texts)).not.toMatch(/think|private chain|unfinished reasoning|plan the outline/i);
  expect(run.chapters).toEqual(['Only Chapter']);
  expect(saved['Book - Published.md']).toContain('# The Ledger');
  expect(saved['Book - Published.md']).toContain('Mara kept the ledger.');
  expect(saved['Book - Published.md']).toContain('She rowed out at dawn.');
  for (const text of Object.values(saved)) expect(text).not.toMatch(/<\/?think>|private chain|unfinished reasoning|plan the outline/i);
});
