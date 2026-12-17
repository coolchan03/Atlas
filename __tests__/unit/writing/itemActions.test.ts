import { chatItem, chatTranscript, elaborateItem, startBookFromItem, summarizeItem } from '../../../src/writing/itemActions';
import { isActionResult } from '../../../src/writing/projectActions';
import { useBookRuns } from '../../../src/book/bookRun';
import { completeSmallTask } from '../../../src/services/engines';

const mockSave = jest.fn(async (_: unknown) => undefined);
jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn(async () => 'A short summary.') }));
jest.mock('../../../src/services/rag', () => ({ ragService: { saveProjectNote: (x: unknown) => mockSave(x) } }));

const chat = { title: 'Plot ideas', projectId: 'p1', messages: [{ role: 'user', content: 'A lighthouse keeper' }, { role: 'assistant', content: 'Who finds a map' }, { role: 'system', content: 'hidden' }] };

describe('actions on one chat or document', () => {
  beforeEach(() => { mockSave.mockClear(); useBookRuns.setState({ runs: [] } as never); });

  it('reads a chat as Me and Atlantis lines, and refuses a locked or loose chat', () => {
    expect(chatTranscript(chat)).toBe('Me: A lighthouse keeper\nAtlantis: Who finds a map');
    expect(chatItem({ ...chat, pinVerifier: 'x' })).toBe('Unlock the chat first.');
    expect(chatItem({ ...chat, projectId: undefined })).toMatch(/Move the chat into a project/);
    expect(chatItem(chat)).toMatchObject({ projectId: 'p1', name: 'chat Plot ideas' });
  });

  it('saves a summary and a fuller version beside the original, and never reads them back in', async () => {
    const item = { projectId: 'p1', name: 'Chapter 2', text: 'The storm came early.' };
    expect(await summarizeItem(item)).toBe('Saved the summary as "Summary of Chapter 2".');
    expect(mockSave).toHaveBeenCalledWith({ projectId: 'p1', name: 'Summary of Chapter 2', text: 'A short summary.', mode: 'replace' });
    expect(await elaborateItem(item)).toMatch(/^Saved the fuller version as "Elaboration of Chapter 2"/);
    expect(isActionResult('Summary of Chapter 2')).toBe(true);
    expect(isActionResult('Summary notes')).toBe(false);
    expect(completeSmallTask).toHaveBeenCalledTimes(2);
  });

  it('starts a book from a chat', () => {
    const item = chatItem(chat);
    if (typeof item === 'string') throw new Error(item);
    expect(startBookFromItem(item)).toMatch(/^Started the book "Plot ideas"/);
    expect(useBookRuns.getState().runs[0]).toMatchObject({ projectId: 'p1', title: 'Plot ideas' });
  });
});
