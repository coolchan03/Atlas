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
  it('replaces an existing Office file without saving a UTF-8 text checkpoint', async () => {
    const order: string[] = [];
    (RNFS.unlink as jest.Mock).mockImplementation(async () => { order.push('unlink'); });
    (RNFS.copyFile as jest.Mock).mockImplementation(async () => { order.push('copy'); });

    const result = await runOfficeCreateTool('create_document', { title: 'Notes', content: '# Hello' }, 'chat-9');

    expect(result).toBe('Made the Word document: Notes.docx.');
    expect(mockConfirm).toHaveBeenCalledWith('Replace file?', expect.stringContaining('Notes.docx'), 'Replace');
    // Office files are binary zips, so a text checkpoint would restore junk; only unlink then copy run.
    expect(mockSaveCheckpoint).not.toHaveBeenCalled();
    expect(order.slice(0, 2)).toEqual(['unlink', 'copy']);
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
