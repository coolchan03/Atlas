/**
 * The person's notes shape a book: their journal pages and project files are given to the story bible and outline stages,
 * and the switch can leave them out. Fakes sit at the device boundary: the model call and the project document store.
 */
import { gatherJournalNotes, startBook, startWritingBook } from '../../../src/writing/projectActions';
import { runBook, useBookRuns } from '../../../src/book/bookRun';
import { completeSmallTask } from '../../../src/services/engines';
import { useJournal } from '../../../src/journal/store';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useChatStore } from '../../../src/stores/chatStore';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
const mockDocs: Record<string, Array<{ id: number; name: string }>> = {};
const mockTexts: Record<string, string> = {};
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async (id: string) => mockDocs[id] ?? []),
    readDocumentText: jest.fn(async (_id: string, docId: number) => mockTexts[String(docId)] ?? ''),
    saveProjectNote: jest.fn(async () => undefined),
  },
}));

const reply = (prompt: string): string => (/Write the outline/.test(prompt) ? '1. First\n2. Second' : `text for: ${prompt.slice(0, 20)}`);

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [{ id: 'novel', name: 'The Lighthouse', description: '', systemPrompt: '', kind: 'writing' }] as never });
  useChatStore.setState({ conversations: [] });
  useJournal.setState({ entries: [] });
  Object.keys(mockDocs).forEach((k) => delete mockDocs[k]);
  Object.keys(mockTexts).forEach((k) => delete mockTexts[k]);
  (completeSmallTask as jest.Mock).mockImplementation(async (m: Array<{ content: string }>) => reply(m[0].content));
});

it('collects journal pages newest first, skips blank pages and cuts long notes', () => {
  useJournal.setState({ entries: [
    { day: '2026-12-01', text: 'Older page about tides.', mood: null, updatedAt: 1 },
    { day: '2026-12-03', text: 'Newer page about the keeper.', mood: 4, updatedAt: 3 },
    { day: '2026-12-02', text: '   ', mood: 3, updatedAt: 2 },
  ] });
  const all = gatherJournalNotes();
  expect(all.pages).toBe(2);
  expect(all.text.indexOf('2026-12-03')).toBeLessThan(all.text.indexOf('2026-12-01'));
  expect(all.text).not.toContain('2026-12-02');
  const short = gatherJournalNotes(25);
  expect(short.cut).toBe(true);
  expect(short.text.length).toBeLessThanOrEqual(25);
  expect(short.pages).toBe(1);
});

it('adds journal pages and the project files as notes to a book started from an idea, and leaves them out when asked', async () => {
  useJournal.setState({ entries: [{ day: '2026-12-03', text: 'My keeper always carries a brass key.', mood: null, updatedAt: 1 }] });
  mockDocs.novel = [{ id: 5, name: 'Lighthouse notes.md' }];
  mockTexts['5'] = 'The lighthouse was built in 1890.';
  const started = await startBook('novel', { title: 'The Storm', idea: 'A keeper and a storm' });
  const run = useBookRuns.getState().runs[0];
  expect(run.premise).toBe('A keeper and a storm');
  expect(run.notes).toContain('My keeper always carries a brass key.');
  expect(run.notes).toContain('The lighthouse was built in 1890.');
  expect(started.message).toMatch(/Your notes were included/);

  useBookRuns.setState({ runs: [] });
  const plain = await startBook('novel', { title: 'The Storm', idea: 'A keeper and a storm', useNotes: false });
  expect(useBookRuns.getState().runs[0].notes).toBeUndefined();
  expect(plain.message).not.toMatch(/notes were included/);
});

it('adds journal pages to a book started from the project chats and files', async () => {
  useJournal.setState({ entries: [{ day: '2026-12-03', text: 'I want a happy ending at the harbour.', mood: null, updatedAt: 1 }] });
  mockDocs.novel = [{ id: 5, name: 'Lighthouse notes.md' }];
  mockTexts['5'] = 'Mara finds the lighthouse locked.';
  await startBook('novel');
  const run = useBookRuns.getState().runs[0];
  expect(run.premise).toContain('Mara finds the lighthouse locked.');
  expect(run.notes).toContain('I want a happy ending at the harbour.');
});

it('gives the notes to the story bible and outline stages of the book', async () => {
  useJournal.setState({ entries: [{ day: '2026-12-03', text: 'The keeper has a brass key.', mood: null, updatedAt: 1 }] });
  const started = await startBook('novel', { title: 'The Storm', idea: 'A keeper and a storm' });
  await runBook(started.runId!, { retryDelayMs: 0, retries: 0 });
  expect(useBookRuns.getState().runs[0].status).toBe('done');
  const prompts = (completeSmallTask as jest.Mock).mock.calls.map((c) => c[0][0].content as string);
  expect(prompts[0]).toMatch(/Write a story bible/);
  expect(prompts[0]).toContain('The keeper has a brass key.');
  expect(prompts[1]).toMatch(/Write the outline/);
  expect(prompts[1]).toContain('The keeper has a brass key.');
  expect(prompts[2]).not.toContain('The keeper has a brass key.');
});

it('keeps the person\'s notes when the project already has a story bible', async () => {
  mockDocs.novel = [{ id: 9, name: 'Story bible.md' }];
  mockTexts['9'] = '# Story bible\n\n## Characters\n\nMara keeps the lighthouse.';
  useJournal.setState({ entries: [{ day: '2026-12-03', text: 'The keeper has a brass key.', mood: null, updatedAt: 1 }] });
  const started = await startBook('novel', { idea: 'A keeper and a storm' });
  expect(started.message).toMatch(/starts from your story bible/);
  await runBook(started.runId!, { retries: 0, retryDelayMs: 0 });
  const first = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(first).toMatch(/Write the outline/);
  expect(first).toContain('The keeper has a brass key.');
});

it('keeps the chosen story length on the run and says it in the started message', async () => {
  const started = await startBook('novel', { title: 'Tiny Tale', idea: 'A small storm', length: 'short' });
  expect(useBookRuns.getState().runs[0].length).toBe('short');
  expect(started.message).toMatch(/^Started the book "Tiny Tale" as a short story/);
  expect(started.message).toContain('2,000 to 7,500 words');
  expect(started.message).toContain('1 to 3 chapters');
});

it('includes the notes when a book is started by Write a book from the project page', async () => {
  useJournal.setState({ entries: [{ day: '2026-12-03', text: 'A brass key in every chapter.', mood: null, updatedAt: 1 }] });
  mockDocs.novel = [{ id: 5, name: 'Lighthouse notes.md' }];
  mockTexts['5'] = 'Mara finds the lighthouse locked.';
  const message = await startWritingBook('novel');
  expect(message).toMatch(/journal notes were included/);
  expect(useBookRuns.getState().runs[0].notes).toContain('A brass key in every chapter.');
});
