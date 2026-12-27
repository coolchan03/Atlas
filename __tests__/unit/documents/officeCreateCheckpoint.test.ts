/**
 * Creating an Office file over an existing file asks first, then keeps a checkpoint of the old file before it is
 * replaced, and passes the chat id so private or protected chats stay out of checkpoints.
 */
const mockConfirm = jest.fn(async (..._args: unknown[]) => true as boolean);
const mockResolvePath = jest.fn(async (path: string) => path);
const mockSaveCheckpoint = jest.fn(async (..._args: unknown[]) => ({ id: 'cp-1' }));

jest.mock('../../../src/atlasTools/deviceTools', () => ({
  confirm: (...args: unknown[]) => mockConfirm(...args),
  resolvePath: (path: string) => mockResolvePath(path),
}));
jest.mock('../../../src/services/checkpoints/fileCheckpoints', () => ({
  saveFileCheckpoint: (...args: unknown[]) => mockSaveCheckpoint(...args),
}));

import RNFS from 'react-native-fs';
import { zip } from 'react-native-zip-archive';
import { runOfficeCreateTool } from '../../../src/documents/officeCreate';

beforeEach(() => {
  jest.clearAllMocks();
  mockConfirm.mockResolvedValue(true);
  mockSaveCheckpoint.mockResolvedValue({ id: 'cp-1' });
  (RNFS.exists as jest.Mock).mockResolvedValue(true);
  (RNFS.writeFile as jest.Mock).mockResolvedValue(undefined);
  (RNFS.mkdir as jest.Mock).mockResolvedValue(undefined);
  (RNFS.unlink as jest.Mock).mockResolvedValue(undefined);
  (RNFS.copyFile as jest.Mock).mockResolvedValue(undefined);
  (zip as jest.Mock).mockResolvedValue('/mock/caches/office.zip');
});

afterEach(() => {
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
});

describe('office file creation over an existing file', () => {
  it('saves a checkpoint before replacing the old file', async () => {
    const order: string[] = [];
    mockSaveCheckpoint.mockImplementation(async () => { order.push('checkpoint'); return { id: 'cp-1' }; });
    (RNFS.unlink as jest.Mock).mockImplementation(async () => { order.push('unlink'); });
    (RNFS.copyFile as jest.Mock).mockImplementation(async () => { order.push('copy'); });

    const result = await runOfficeCreateTool('create_document', { title: 'Notes', content: '# Hello' }, 'chat-9');

    expect(result).toBe('Made the Word document: Notes.docx.');
    expect(mockConfirm).toHaveBeenCalledWith('Replace file?', expect.stringContaining('Notes.docx'), 'Replace');
    expect(mockSaveCheckpoint).toHaveBeenCalledWith('Notes.docx', { note: 'Before replace', conversationId: 'chat-9' });
    // Cleanup also removes the temporary files after the copy, so only the first steps are compared.
    expect(order.slice(0, 3)).toEqual(['checkpoint', 'unlink', 'copy']);
  });

  it('saves no checkpoint when the person declines the replace', async () => {
    mockConfirm.mockResolvedValue(false);
    const result = await runOfficeCreateTool('create_document', { title: 'Notes', content: '# Hello' }, 'chat-9');
    expect(result).toContain('Nothing was saved');
    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
    expect(RNFS.copyFile).not.toHaveBeenCalled();
  });

  it('saves no checkpoint when the target file is new', async () => {
    (RNFS.exists as jest.Mock).mockResolvedValue(false);
    const result = await runOfficeCreateTool('create_document', { title: 'Fresh', content: '# New' }, 'chat-9');
    expect(result).toBe('Made the Word document: Fresh.docx.');
    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
    expect(mockConfirm).not.toHaveBeenCalled();
  });
});
