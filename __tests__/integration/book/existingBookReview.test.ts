/** Reviewing an old/existing book: critic -> writer -> final editor, saving a new revised book and report without changing the original. */
let mockProjects: any[] = [];
let mockDocs: Array<{ id: number; name: string }> = [];
let mockTexts: Record<number, string> = {};
const savedNotes: Array<{ projectId: string; name: string; text: string; mode?: string }> = [];

jest.mock('../../../src/stores/projectStore', () => ({
  useProjectStore: { getState: () => ({ projects: mockProjects }) },
}));
jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_id: string, docId: number) => mockTexts[docId] ?? ''),
    saveProjectNote: jest.fn(async (note: { projectId: string; name: string; text: string; mode?: string }) => { savedNotes.push(note); }),
  },
}));
jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));

import { reviewExistingBook, BOOK_REVIEWED_DOC, BOOK_REVISED_DRAFT_DOC, BOOK_REVIEW_REPORT_DOC, type ReviewStage } from '../../../src/book/existingBookReview';
import { selectBookDocuments } from '../../../src/writing/bookExport';
import { useBookTurns, type Writer } from '../../../src/book/bookTurns';
import { manuscriptFromFiles } from '../../../src/book/bookSource';
import { useBookPipeline } from '../../../src/writing/bookPipelineStore';

const OLD_BOOK = [
  '\x3cthink\x3e',
  'private model plan',
  '\x3c/think\x3e',
  '# The Ledger',
  '',
  '## The Harbor',
  '',
  'Mara kept the harbor ledger. [write later]',
  '',
  'She rowed out at dawn.',
].join('\n');

beforeEach(() => {
  jest.clearAllMocks();
  savedNotes.length = 0;
  mockProjects = [{ id: 'story', name: 'The Ledger', description: 'A harbor story.', kind: 'writing' }];
  mockDocs = [{ id: 1, name: 'Book - Published.md' }];
  mockTexts = { 1: OLD_BOOK };
  useBookTurns.setState({ projects: {} });
  useBookPipeline.setState({ pipelines: {}, artifacts: {} });
});

it('runs the critic, writer and final editor on an existing book and saves the revised copy and report', async () => {
  const stages: ReviewStage[] = [];
  const writer: Writer = async ({ frozen, findings }) => ({
    edits: findings.map((finding) => {
      const paragraph = frozen.paragraphs.find((p) => p.id === finding.paragraphId);
      const newText = finding.kind === 'placeholder'
        ? 'Mara kept the harbor ledger.'
        : (paragraph?.text ?? '').replace(finding.evidence, '').trim();
      return { findingId: finding.id, paragraphId: finding.paragraphId, newText: newText || 'Mara checked the ledger.' };
    }),
    notes: 'Fix only the critic findings.',
  });

  const result = await reviewExistingBook({
    projectId: 'story', reader: async () => [], writer,
    onProgress: (stage) => stages.push(stage),
  });

  expect(result.ok).toBe(true);
  expect(result.original?.title).toBe('The Ledger');
  expect(JSON.stringify(result.original)).not.toMatch(/private model plan|think/i);
  expect(result.critic?.status).toBe('complete');
  expect(result.critic?.coverage.complete).toBe(true);
  expect(result.critic?.findings.some((finding) => finding.kind === 'placeholder')).toBe(true);
  expect(result.writer?.changedParagraphIds).toContain('ch1-p1');
  expect(result.editor?.status).toBe('approved');
  expect(result.editor?.manuscript.paragraphs[0].text).toBe('Mara kept the harbor ledger.');
  expect(stages).toEqual(['load', 'critic', 'writer', 'editor', 'saving']);

  expect(savedNotes.map((note) => note.name)).toEqual([BOOK_REVIEWED_DOC, BOOK_REVIEW_REPORT_DOC]);
  const revised = savedNotes.find((note) => note.name === BOOK_REVIEWED_DOC)!.text;
  expect(revised).toContain('# The Ledger');
  expect(revised).toContain('## The Harbor');
  expect(revised).toContain('Mara kept the harbor ledger.');
  expect(revised).not.toMatch(/\[write later\]|private model plan|<think>/i);
  const report = savedNotes.find((note) => note.name === BOOK_REVIEW_REPORT_DOC)!.text;
  expect(report).toMatch(/Critic report/);
  expect(report).toMatch(/Writer changes/);
  expect(report).toMatch(/Final Editor checks/);
  expect(report).toMatch(/placeholder/i);

  const turn = useBookTurns.getState().projects.story;
  expect(turn.original?.title).toBe('The Ledger');
  expect(turn.criticState?.findings.length).toBeGreaterThan(0);
  expect(turn.writerState?.changedParagraphIds).toContain('ch1-p1');
  expect(turn.editorReport?.status).toBe('approved');
  const artifacts = useBookPipeline.getState().artifacts.story;
  expect(artifacts?.criticReport?.complete).toBe(true);
  expect(artifacts?.revisedManuscript?.manuscriptVersion).toBe(result.editor?.manuscript.versionId);
  expect(artifacts?.independentReview?.approved).toBe(true);
  // A later export uses the reviewed copy instead of the older published text.
  const docs = [
    { name: 'Book - Published.md', title: 'Book - Published', markdown: OLD_BOOK },
    { name: BOOK_REVIEWED_DOC, title: 'Book - Reviewed', markdown: revised },
    { name: BOOK_REVIEW_REPORT_DOC, title: 'Book - Review report', markdown: report },
  ];
  expect(selectBookDocuments({ kind: 'writing' }, docs).map((doc) => doc.name)).toEqual([BOOK_REVIEWED_DOC]);
});

it('saves an unapproved revision as a draft and never overwrites Book - Reviewed.md', async () => {
  const writer: Writer = async () => ({ edits: [], conflicts: [], notes: 'No change applied.' });
  const result = await reviewExistingBook({ projectId: 'story', reader: async () => [], writer });
  expect(result.ok).toBe(true);
  expect(result.editor?.status).not.toBe('approved');
  expect(savedNotes.map((note) => note.name)).toEqual([BOOK_REVISED_DRAFT_DOC, BOOK_REVIEW_REPORT_DOC]);
  expect(savedNotes.some((note) => note.name === BOOK_REVIEWED_DOC)).toBe(false);
  expect(result.revisedDocument).toBe(BOOK_REVISED_DRAFT_DOC);
  expect(result.message).toMatch(/draft/i);
});

it('does not start the writer when the critic is blocked, and keeps the critic state visible', async () => {
  const writer = jest.fn() as unknown as Writer;
  const result = await reviewExistingBook({
    projectId: 'story', writer,
    reader: async () => { throw new Error('model fell over'); },
  });
  expect(result.ok).toBe(false);
  expect(result.stage).toBe('critic');
  expect(result.critic?.status).toBe('blocked');
  expect(result.critic?.blockers.join(' ')).toMatch(/model failed/i);
  expect(writer).not.toHaveBeenCalled();
  expect(savedNotes).toEqual([]);
  expect(useBookTurns.getState().projects.story.criticState?.status).toBe('blocked');
});

it('reviews a book brought in from a file without touching the project\'s own book', async () => {
  const manuscript = manuscriptFromFiles([{ name: 'Other book.md', text: '# Salt\n\n## One\n\nIvo mended the nets.' }]);
  const result = await reviewExistingBook({ projectId: 'story', manuscript, reader: async () => [], writer: async () => ({ edits: [], conflicts: [] }) });
  expect(result.ok).toBe(true);
  expect(useBookTurns.getState().projects.story).toBeUndefined();
  expect(useBookPipeline.getState().artifacts.story).toBeUndefined();
});
