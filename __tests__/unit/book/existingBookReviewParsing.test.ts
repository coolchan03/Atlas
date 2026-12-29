/** Model adapters for the existing-book editorial review: JSON extraction, clean Writer edits and valid Critic findings. */
import { completeSmallTask } from '../../../src/services/engines';
import {
  criticReaderFromModel, writerFromModel, parseModelJson, BOOK_REVIEWED_DOC,
} from '../../../src/book/existingBookReview';
import { freezeManuscript, chunkManuscript } from '../../../src/book/manuscript';
import type { CriticFinding } from '../../../src/book/literaryCritic';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));

beforeEach(() => { jest.clearAllMocks(); });

it('reads JSON from plain replies, code fences, surrounding prose and thinking wrappers', () => {
  expect(parseModelJson('{"a":1}')).toEqual({ a: 1 });
  expect(parseModelJson('```json\n[{"id":"x"}]\n```')).toEqual([{ id: 'x' }]);
  expect(parseModelJson('Here is the result:\n{"edits":[]}\nDone.')).toEqual({ edits: [] });
  expect(parseModelJson('\x3cthink\x3e\nI should return a list.\n\x3c/think\x3e\n[{"findingId":"CRIT-0001"}]')).toEqual([{ findingId: 'CRIT-0001' }]);
  expect(() => parseModelJson('')).toThrow(/empty/);
  expect(() => parseModelJson('no json here')).toThrow(/did not return JSON/);
  expect(() => parseModelJson('[not valid json')).toThrow(/could not be read/);
});

it('builds a Critic reader prompt with paragraph ids and passes through the proposed findings for validation', async () => {
  const book = freezeManuscript({ title: 'Book', chapters: [{ title: 'One', paragraphs: ['Mara kept the ledger.'] }] });
  const chunk = chunkManuscript(book, 400)[0];
  (completeSmallTask as jest.Mock).mockResolvedValue('\x3cthink\x3ethoughtful note\n\x3c/think\x3e\n```json\n[{"paragraphId":"ch1-p1","evidence":"Mara kept the ledger.","severity":"major","kind":"literary","readerImpact":"Slow.","requiredChange":"Show action."}]\n```');
  const reader = criticReaderFromModel();
  const findings = await reader({
    chunk, manuscript: book, brief: { genre: 'fiction' }, prompt: 'CRITIC PROMPT', crossChapterContext: [],
  } as never);
  expect(findings).toHaveLength(1);
  expect(findings[0].paragraphId).toBe('ch1-p1');
  const prompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(prompt).toContain('CRITIC PROMPT');
  expect(prompt).toContain('ch1-p1: Mara kept the ledger.');
  expect(prompt).toMatch(/JSON array/);
  (completeSmallTask as jest.Mock).mockResolvedValue('{"findings":[]}');
  await expect(reader({ chunk, manuscript: book, brief: { genre: 'fiction' }, prompt: 'p', crossChapterContext: [] } as never)).resolves.toEqual([]);
  (completeSmallTask as jest.Mock).mockResolvedValue('{"wrong":true}');
  await expect(reader({ chunk, manuscript: book, brief: { genre: 'fiction' }, prompt: 'p', crossChapterContext: [] } as never)).rejects.toThrow(/list of findings/);
});

it('builds a Writer that edits only stored finding ids and cleans thinking from new paragraph text', async () => {
  const book = freezeManuscript({ title: 'Book', chapters: [{ title: 'One', paragraphs: ['Mara kept the ledger.', 'The ending was vague.'] }] });
  const findings: CriticFinding[] = [{
    id: 'CRIT-0001', severity: 'major', kind: 'literary', manuscriptVersion: book.versionId, paragraphId: 'ch1-p1',
    chapterIndex: 0, evidence: 'Mara kept the ledger.', readerImpact: 'Slow opening.', requiredChange: 'Show the action.',
    relatedPassages: [], status: 'open', source: 'model',
  }];
  (completeSmallTask as jest.Mock).mockResolvedValue('```json\n{"edits":[{"findingId":"CRIT-0001","paragraphId":"ch1-p1","newText":"\x3cthink\x3esecret\x3c/think\x3e\\nMara opened the ledger.\\n\x3c/think\x3e"}],"conflicts":[],"notes":"\x3cthink\x3ex\n\x3c/think\x3eSmall change."}\n```');
  const writer = writerFromModel();
  const revision = await writer({
    frozen: book, findings, lockedParagraphIds: [], prompt: 'WRITER PROMPT', brief: { genre: 'fiction' },
  });
  expect(revision.edits).toEqual([{ findingId: 'CRIT-0001', paragraphId: 'ch1-p1', newText: 'Mara opened the ledger.' }]);
  expect(revision.conflicts).toEqual([]);
  expect(revision.notes).toBe('Small change.');
  const prompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(prompt).toContain('WRITER PROMPT');
  expect(prompt).toContain('CRIT-0001');
  expect(prompt).toContain('ch1-p1: Mara kept the ledger.');
  expect(BOOK_REVIEWED_DOC).toBe('Book - Reviewed.md');

  (completeSmallTask as jest.Mock).mockClear();
  await expect(writer({ frozen: book, findings: [], lockedParagraphIds: [], prompt: 'p', brief: { genre: 'fiction' } })).resolves.toEqual({ edits: [], conflicts: [] });
  expect(completeSmallTask).not.toHaveBeenCalled();
  (completeSmallTask as jest.Mock).mockResolvedValue('not json');
  await expect(writer({ frozen: book, findings, lockedParagraphIds: [], prompt: 'p', brief: { genre: 'fiction' } })).rejects.toThrow(/JSON/);
});
