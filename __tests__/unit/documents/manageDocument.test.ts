const mockReadFile = jest.fn(async (path: string, offset: number) => `read ${path} @${offset}`);
const mockReadSpreadsheetText = jest.fn(async (path: string) => `csv ${path}`);
const mockWriteFile = jest.fn(async (path: string, content: string, options: unknown) => `saved ${path} ${content.length} ${JSON.stringify(options)}`);
const mockOpenFile = jest.fn(async (path: string) => `opened ${path}`);
const mockWritePdfTool = jest.fn(async (..._args: unknown[]) => 'Saved the PDF.');

jest.mock('../../../src/atlasTools/deviceTools', () => ({
  readFile: (...args: [string, number]) => mockReadFile(...args),
  readSpreadsheetText: (...args: [string]) => mockReadSpreadsheetText(...args),
  writeFile: (...args: [string, string, unknown]) => mockWriteFile(...args),
  openFile: (...args: [string]) => mockOpenFile(...args),
}));
jest.mock('../../../src/coding/workFolder', () => ({ pathForChat: async (path: string) => `chat-workspace/${path}` }));
jest.mock('../../../src/services/pdf/pdfTool', () => ({ runWritePdfTool: (...args: unknown[]) => mockWritePdfTool(...args) }));

import { runManageDocument } from '../../../src/documents/manageDocument';

beforeEach(() => jest.clearAllMocks());

describe('manage_document', () => {
  it('reads files and routes CSV reads through the spreadsheet parser', async () => {
    expect(await runManageDocument({ action: 'read', path: 'notes.txt', offset: 12 }, 'chat-1')).toBe('read chat-workspace/notes.txt @12');
    expect(mockReadFile).toHaveBeenCalledWith('chat-workspace/notes.txt', 12);
    expect(await runManageDocument({ action: 'read', path: 'ledger.csv', format: 'spreadsheet' }, 'chat-1')).toBe('csv chat-workspace/ledger.csv');
    expect(mockReadSpreadsheetText).toHaveBeenCalledWith('chat-workspace/ledger.csv');
  });

  it('passes chat scope and append mode to writes, and routes external opening', async () => {
    expect(await runManageDocument({ action: 'save', path: 'notes.txt', content: 'hello', append: true }, 'chat-2')).toContain('saved chat-workspace/notes.txt');
    expect(mockWriteFile).toHaveBeenCalledWith('chat-workspace/notes.txt', 'hello', { append: true, conversationId: 'chat-2' });
    expect(await runManageDocument({ action: 'open', path: 'notes.txt' }, 'chat-2')).toBe('opened chat-workspace/notes.txt');
    expect(mockOpenFile).toHaveBeenCalledWith('chat-workspace/notes.txt');
  });

  it('rejects empty saves rather than replacing a file with empty content', async () => {
    expect(await runManageDocument({ action: 'save', path: 'notes.txt', content: '  ' }, 'chat-2')).toMatch(/Nothing was written/);
    expect(mockWriteFile).not.toHaveBeenCalled();
  });

  it('saves a created PDF at the path the person gave', async () => {
    expect(await runManageDocument({ action: 'create', format: 'pdf', path: 'report.pdf', title: 'Report', content: '# Report' }, 'chat-3')).toBe('Saved the PDF.');
    expect(mockWritePdfTool).toHaveBeenCalledWith(expect.objectContaining({ title: 'Report', content: '# Report' }), { targetPath: 'chat-workspace/report.pdf' });
  });
});
