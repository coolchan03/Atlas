import RNFS from 'react-native-fs';
import {
  checkpointContentHash, markFileCheckpointApplied, restoreFileCheckpoint, saveFileCheckpoint, useFileCheckpoints,
} from '../../../../src/services/checkpoints/fileCheckpoints';

const files = new Map<string, string>();

beforeEach(() => {
  files.clear();
  useFileCheckpoints.setState({ entries: [] });
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => files.has(p));
  (RNFS.readFile as jest.Mock).mockImplementation(async (p: string) => {
    if (!files.has(p)) throw new Error('ENOENT');
    return files.get(p);
  });
  (RNFS.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); });
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => { files.delete(p); });
  (RNFS.mkdir as jest.Mock).mockImplementation(async () => undefined);
});

describe('checkpoint external edit detection', () => {
  it('stops before restoring when the file changed outside Atlantis', async () => {
    files.set('/w/notes.txt', 'original');
    const saved = await saveFileCheckpoint('/w/notes.txt', { note: 'Before replace' });
    files.set('/w/notes.txt', 'approved change');
    const approvedHash = checkpointContentHash('approved change');
    // Someone edits the file in another app after the approved change.
    files.set('/w/notes.txt', 'outside edit');

    await expect(restoreFileCheckpoint(saved!.id, { expectedCurrentHash: approvedHash }))
      .rejects.toThrow(/edited outside Atlantis/);
    expect(files.get('/w/notes.txt')).toBe('outside edit');
    expect(useFileCheckpoints.getState().entries).toHaveLength(1);
  });

  it('restores when the current text matches the expected hash and keeps a safety copy', async () => {
    files.set('/w/notes.txt', 'original');
    const saved = await saveFileCheckpoint('/w/notes.txt', { note: 'Before replace' });
    files.set('/w/notes.txt', 'approved change');

    const message = await restoreFileCheckpoint(saved!.id, { expectedCurrentHash: checkpointContentHash('approved change') });
    expect(message).toMatch(/Restored/);
    expect(files.get('/w/notes.txt')).toBe('original');
    expect(useFileCheckpoints.getState().entries[0].note).toBe('Before restore');
  });

  it('uses the hash recorded after the approved write to detect a later external edit', async () => {
    files.set('/w/notes.txt', 'original');
    const saved = await saveFileCheckpoint('/w/notes.txt');
    files.set('/w/notes.txt', 'approved change');
    markFileCheckpointApplied(saved!.id, 'approved change');
    files.set('/w/notes.txt', 'outside edit');
    await expect(restoreFileCheckpoint(saved!.id)).rejects.toThrow(/edited outside Atlantis/);
    expect(files.get('/w/notes.txt')).toBe('outside edit');
  });

  it('treats a missing file as an external change when a hash was expected', async () => {
    files.set('/w/notes.txt', 'original');
    const saved = await saveFileCheckpoint('/w/notes.txt');
    files.delete('/w/notes.txt');
    await expect(restoreFileCheckpoint(saved!.id, { expectedCurrentHash: checkpointContentHash('approved change') }))
      .rejects.toThrow(/edited outside Atlantis/);
  });
});
