/**
 * A story bible that cannot be read must not stop starting a book: the book skips that file and uses the next readable one.
 */
import { startBook } from '../../../src/writing/projectActions';
import { gatherStoryBible } from '../../../src/writing/projectActions';
import { useBookRuns } from '../../../src/book/bookRun';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useChatStore } from '../../../src/stores/chatStore';
import { useJournal } from '../../../src/journal/store';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
const mockDocs: Record<string, Array<{ id: number; name: string }>> = {};
const mockTexts: Record<string, string> = {};
const mockUnreadable = new Set<number>();
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async (id: string) => mockDocs[id] ?? []),
    readDocumentText: jest.fn(async (_id: string, docId: number) => {
      if (mockUnreadable.has(docId)) throw new Error('Could not read the encrypted document.');
      return mockTexts[String(docId)] ?? '';
    }),
    saveProjectNote: jest.fn(async () => undefined),
  },
}));

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [{ id: 'novel', name: 'The Lighthouse', description: '', systemPrompt: '', kind: 'writing' }] as never });
  useChatStore.setState({ conversations: [] });
  useJournal.setState({ entries: [] });
  Object.keys(mockDocs).forEach((k) => delete mockDocs[k]);
  Object.keys(mockTexts).forEach((k) => delete mockTexts[k]);
  mockUnreadable.clear();
});

it('skips an unreadable story bible file and uses the next readable one', async () => {
  mockDocs.novel = [{ id: 1, name: 'Story bible.md' }, { id: 2, name: 'Story bible backup.md' }];
  mockTexts['1'] = 'Damaged copy.';
  mockTexts['2'] = '# Story bible\n\nMara keeps the lighthouse.';
  mockUnreadable.add(1);

  await expect(gatherStoryBible('novel')).resolves.toContain('Mara keeps the lighthouse.');
});

it('still starts a book when every story bible file is unreadable', async () => {
  mockDocs.novel = [{ id: 1, name: 'Story bible.md' }];
  mockUnreadable.add(1);

  const started = await startBook('novel', { idea: 'A keeper and a storm', useNotes: false });
  expect(started.runId).toBeTruthy();
  expect(started.message).toMatch(/Started the book/);
  expect(started.message).not.toMatch(/starts from your story bible/);
  expect(useBookRuns.getState().runs[0].stage).toBe(0);
});
