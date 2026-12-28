/**
 * Importing a multi-shard GGUF picks every shard at once. All shards are copied next to the first one,
 * and the imported model is one entry whose size is the whole set.
 */
import RNFS from 'react-native-fs';
import { importGgufFiles } from '../../../src/screens/ModelsScreen/importHelpers';

const mockedRNFS = RNFS as jest.Mocked<typeof RNFS>;

describe('importing a sharded model', () => {
  it('copies all shards beside the first one, replaces the main file only after the copy, and lists the model once', async () => {
    jest.clearAllMocks();
    mockedRNFS.exists.mockResolvedValue(false);
    mockedRNFS.stat.mockResolvedValue({ size: 100, isFile: () => true } as any);
    mockedRNFS.copyFile.mockResolvedValue(undefined as any);
    const added: Array<{ filePath: string; size: number }> = [];
    const setAlertState = jest.fn();

    await importGgufFiles([
      { uri: 'content://d/Qwen4-35B-Q4_K_M-00002-of-00003.gguf', name: 'Qwen4-35B-Q4_K_M-00002-of-00003.gguf', size: 100 },
      { uri: 'content://d/Qwen4-35B-Q4_K_M-00001-of-00003.gguf', name: 'Qwen4-35B-Q4_K_M-00001-of-00003.gguf', size: 100 },
      { uri: 'content://d/Qwen4-35B-Q4_K_M-00003-of-00003.gguf', name: 'Qwen4-35B-Q4_K_M-00003-of-00003.gguf', size: 100 },
    ], {
      setAlertState,
      setImportProgress: jest.fn(),
      addDownloadedModel: (m) => { added.push({ filePath: m.filePath, size: m.fileSize }); },
    });

    const copied = mockedRNFS.copyFile.mock.calls.map(c => String(c[1]).split('/').pop());
    expect(copied).toEqual(expect.arrayContaining([
      'Qwen4-35B-Q4_K_M-00001-of-00003.gguf.importing',
      'Qwen4-35B-Q4_K_M-00002-of-00003.gguf',
      'Qwen4-35B-Q4_K_M-00003-of-00003.gguf',
    ]));
    const moved = mockedRNFS.moveFile.mock.calls.map(c => [String(c[0]).split('/').pop(), String(c[1]).split('/').pop()]);
    expect(moved).toContainEqual(['Qwen4-35B-Q4_K_M-00001-of-00003.gguf.importing', 'Qwen4-35B-Q4_K_M-00001-of-00003.gguf']);
    expect(added).toHaveLength(1);
    expect(added[0].filePath.endsWith('Qwen4-35B-Q4_K_M-00001-of-00003.gguf')).toBe(true);
    expect(added[0].size).toBe(300);
    expect(setAlertState).toHaveBeenCalledWith(expect.objectContaining({ title: 'Success' }));
  });
});
