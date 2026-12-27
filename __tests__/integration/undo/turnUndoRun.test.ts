/**
 * Integration: a normal turn's file changes are tagged with one undo run id, so "Undo this run" puts back changed
 * files and removes created files, and leaves changes from other runs alone. Only the file system is faked.
 */
import RNFS from 'react-native-fs';
import { currentUndoRun, inUndoRun, rememberBeforeChange, undoRun, useUndoLog } from '../../../src/services/undo/undoLog';

beforeEach(() => {
  useUndoLog.setState({ entries: [] });
  jest.clearAllMocks();
});

it('tags changes made during a turn run, and has no run outside it', async () => {
  (RNFS.exists as jest.Mock).mockResolvedValue(false);
  expect(currentUndoRun()).toBeUndefined();
  await inUndoRun('turn-9', async () => {
    expect(currentUndoRun()).toBe('turn-9');
    await rememberBeforeChange('/w/new-file.ts', 'Created');
  });
  expect(currentUndoRun()).toBeUndefined();
  await rememberBeforeChange('/w/other.md', 'Created');
  const entries = useUndoLog.getState().entries;
  expect(entries.find((e) => e.path === '/w/new-file.ts')?.run).toBe('turn-9');
  expect(entries.find((e) => e.path === '/w/other.md')?.run).toBeUndefined();
  expect(await undoRun('turn-9')).toEqual(['Undone: /w/new-file.ts']);
  expect(useUndoLog.getState().entries.map((e) => e.path)).toEqual(['/w/other.md']);
});

it('restores a changed file to its old text and removes a file the turn created', async () => {
  const files: Record<string, string> = { '/w/a.txt': 'new text', '/w/created.txt': 'made by AI' };
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => p in files || p.includes('atlas-undo'));
  (RNFS.readFile as jest.Mock).mockImplementation(async (p: string) => {
    if (p.includes('atlas-undo')) return 'old text';
    return files[p] ?? '';
  });
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => { delete files[p]; });
  await inUndoRun('turn-10', async () => {
    await rememberBeforeChange('/w/a.txt', 'Replaced');
    // The second change is a file that did not exist before this change.
    (RNFS.exists as jest.Mock).mockResolvedValueOnce(false);
    await rememberBeforeChange('/w/created.txt', 'Created');
  });
  expect(useUndoLog.getState().entries.filter((e) => e.run === 'turn-10')).toHaveLength(2);
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => p in files || p.includes('atlas-undo'));
  const lines = await undoRun('turn-10');
  expect(lines).toHaveLength(2);
  expect(lines.every((l) => l.startsWith('Undone: '))).toBe(true);
  expect(RNFS.writeFile).toHaveBeenCalledWith('/w/a.txt', 'old text', 'utf8');
  expect(RNFS.unlink).toHaveBeenCalledWith('/w/created.txt');
  expect(useUndoLog.getState().entries).toEqual([]);
});

it('returns an empty list when the turn changed no files', async () => {
  expect(await undoRun('turn-empty')).toEqual([]);
});
