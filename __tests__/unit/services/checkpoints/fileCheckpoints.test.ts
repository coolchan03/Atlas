/** File checkpoints: copies saved before a change, with limits, pruning and restore. */
import RNFS from 'react-native-fs';
import {
  checkpointText, diffFileCheckpoint, listFileCheckpoints, MAX_CHECKPOINT_CHARS, MAX_CHECKPOINTS,
  MAX_CHECKPOINTS_PER_FILE, restoreFileCheckpoint, saveFileCheckpoint, useFileCheckpoints,
} from '../../../../src/services/checkpoints/fileCheckpoints';

const files = new Map<string, string>();

function installFs(): void {
  files.clear();
  (RNFS.exists as jest.Mock).mockImplementation(async (p: string) => files.has(p));
  (RNFS.readFile as jest.Mock).mockImplementation(async (p: string) => {
    if (!files.has(p)) throw new Error('ENOENT');
    return files.get(p);
  });
  (RNFS.writeFile as jest.Mock).mockImplementation(async (p: string, c: string) => { files.set(p, c); });
  (RNFS.unlink as jest.Mock).mockImplementation(async (p: string) => { files.delete(p); });
  (RNFS.mkdir as jest.Mock).mockImplementation(async () => undefined);
}

const backupCount = (): number => [...files.keys()].filter((k) => k.includes('atlas-file-checkpoints')).length;

beforeEach(() => {
  installFs();
  useFileCheckpoints.setState({ entries: [] });
});

describe('file checkpoints', () => {
  it('saves the old text before a change and restores it, keeping the state before the restore', async () => {
    files.set('/w/notes.txt', 'first version');
    const saved = await saveFileCheckpoint('/w/notes.txt', { note: 'Before replace' });
    expect(saved).toMatchObject({ path: '/w/notes.txt', note: 'Before replace', existed: true, chars: 13 });
    files.set('/w/notes.txt', 'second version');

    expect(await checkpointText(saved!.id)).toBe('first version');
    const message = await restoreFileCheckpoint(saved!.id);
    expect(message).toMatch(/Restored \/w\/notes\.txt/);
    expect(files.get('/w/notes.txt')).toBe('first version');
    expect(files.get(`${RNFS.DocumentDirectoryPath}/atlas-file-checkpoints/${saved!.id}.txt`)).toBe('first version');

    const all = listFileCheckpoints({ path: '/w/notes.txt' });
    expect(all).toHaveLength(2);
    expect(all[0].note).toBe('Before restore');
    expect(await checkpointText(all[0].id)).toBe('second version');
  });

  it('removes a file when the checkpoint was saved before the file existed', async () => {
    const saved = await saveFileCheckpoint('/w/new.txt', { note: 'Before create' });
    expect(saved).toMatchObject({ existed: false, chars: 0 });
    expect(await checkpointText(saved!.id)).toBeNull();
    files.set('/w/new.txt', 'created later');
    const message = await restoreFileCheckpoint(saved!.id);
    expect(message).toMatch(/Removed \/w\/new\.txt/);
    expect(files.has('/w/new.txt')).toBe(false);
  });

  it('keeps at most 20 checkpoints for one file and drops the oldest saved text', async () => {
    files.set('/w/a.txt', 'v0');
    for (let i = 0; i < 23; i++) {
      files.set('/w/a.txt', `version ${i}`);
      await saveFileCheckpoint('/w/a.txt', { note: `change ${i}` });
    }
    files.set('/w/b.txt', 'other');
    await saveFileCheckpoint('/w/b.txt');
    const forA = listFileCheckpoints({ path: '/w/a.txt' });
    expect(forA).toHaveLength(MAX_CHECKPOINTS_PER_FILE);
    expect(forA[0].note).toBe('change 22');
    expect(forA[forA.length - 1].note).toBe('change 3');
    expect(listFileCheckpoints({ path: '/w/b.txt' })).toHaveLength(1);
    expect(backupCount()).toBe(MAX_CHECKPOINTS_PER_FILE + 1);
  });

  it('keeps at most 200 checkpoints in all', async () => {
    for (let i = 0; i < 205; i++) {
      files.set(`/w/f${i}.txt`, `text ${i}`);
      await saveFileCheckpoint(`/w/f${i}.txt`);
    }
    expect(useFileCheckpoints.getState().entries).toHaveLength(MAX_CHECKPOINTS);
    expect(listFileCheckpoints()).toHaveLength(MAX_CHECKPOINTS);
    expect(backupCount()).toBe(MAX_CHECKPOINTS);
  });

  it('skips a file larger than the saved-text cap', async () => {
    files.set('/w/big.txt', 'x'.repeat(MAX_CHECKPOINT_CHARS + 1));
    expect(await saveFileCheckpoint('/w/big.txt')).toBeNull();
    expect(listFileCheckpoints()).toEqual([]);
  });

  it('does not save checkpoints for private or unknown chats, and filters by chat', async () => {
    const { useChatStore } = require('../../../../src/stores/chatStore');
    useChatStore.setState({ conversations: [
      { id: 'ordinary', title: 'o', messages: [], isPrivate: false, modelId: 'm', createdAt: '', updatedAt: '' },
      { id: 'private', title: 'p', messages: [], isPrivate: true, modelId: 'm', createdAt: '', updatedAt: '' },
    ] });
    files.set('/w/chat.txt', 'text');
    expect(await saveFileCheckpoint('/w/chat.txt', { conversationId: 'private' })).toBeNull();
    expect(await saveFileCheckpoint('/w/chat.txt', { conversationId: 'unknown-chat' })).toBeNull();
    const saved = await saveFileCheckpoint('/w/chat.txt', { conversationId: 'ordinary', note: 'Before replace' });
    expect(saved).not.toBeNull();
    expect(listFileCheckpoints({ conversationId: 'ordinary' })).toHaveLength(1);
    expect(listFileCheckpoints({ conversationId: 'private' })).toEqual([]);
  });

  it('stops a restore when the current file is too large for a safety copy, and keeps the file', async () => {
    const big = 'x'.repeat(MAX_CHECKPOINT_CHARS + 1);
    files.set('/w/huge.txt', big);
    const savedId = 'cp-old';
    files.set(`${RNFS.DocumentDirectoryPath}/atlas-file-checkpoints/${savedId}.txt`, 'old version');
    useFileCheckpoints.setState({ entries: [{ id: savedId, at: 1, path: '/w/huge.txt', note: 'Before replace', existed: true, chars: 11 }] });
    await expect(restoreFileCheckpoint(savedId)).rejects.toThrow(/could not save a safety copy/i);
    expect(files.get('/w/huge.txt')).toHaveLength(MAX_CHECKPOINT_CHARS + 1);
    expect(useFileCheckpoints.getState().entries).toHaveLength(1);
  });

  it('stops a restore when the checkpoint belongs to a chat that is gone, and keeps the file', async () => {
    files.set('/w/gone.txt', 'current text');
    const savedId = 'cp-gone';
    files.set(`${RNFS.DocumentDirectoryPath}/atlas-file-checkpoints/${savedId}.txt`, 'before');
    useFileCheckpoints.setState({ entries: [{ id: savedId, at: 1, path: '/w/gone.txt', note: 'Before replace', existed: true, chars: 6, conversationId: 'deleted-chat' }] });
    await expect(restoreFileCheckpoint(savedId)).rejects.toThrow(/could not save a safety copy/i);
    expect(files.get('/w/gone.txt')).toBe('current text');
    expect(useFileCheckpoints.getState().entries).toHaveLength(1);
  });

  it('keeps the project id on the safety copy made before a restore', async () => {
    files.set('/w/proj.txt', 'current');
    const savedId = 'cp-proj';
    files.set(`${RNFS.DocumentDirectoryPath}/atlas-file-checkpoints/${savedId}.txt`, 'before');
    useFileCheckpoints.setState({ entries: [{ id: savedId, at: 1, path: '/w/proj.txt', note: 'Before replace', existed: true, chars: 6, projectId: 'proj-1' }] });
    await expect(restoreFileCheckpoint(savedId)).resolves.toMatch(/Restored \/w\/proj\.txt/);
    expect(files.get('/w/proj.txt')).toBe('before');
    const safety = useFileCheckpoints.getState().entries.find((e) => e.note === 'Before restore');
    expect(safety).toMatchObject({ projectId: 'proj-1', existed: true });
  });

  it('does not remove a file when the checkpoint was saved before it existed and no safety copy can be made', async () => {
    files.set('/w/newer.txt', 'x'.repeat(MAX_CHECKPOINT_CHARS + 1));
    useFileCheckpoints.setState({ entries: [{ id: 'cp-absent', at: 1, path: '/w/newer.txt', note: 'Before create', existed: false, chars: 0 }] });
    await expect(restoreFileCheckpoint('cp-absent')).rejects.toThrow(/could not save a safety copy/i);
    expect(files.has('/w/newer.txt')).toBe(true);
  });

  it('shows the difference between a checkpoint and the file now', async () => {
    files.set('/w/diff.txt', 'line one\nline two\n');
    const saved = await saveFileCheckpoint('/w/diff.txt');
    expect(await diffFileCheckpoint(saved!.id)).toBe('The file is the same as this checkpoint.');
    files.set('/w/diff.txt', 'line one\nline changed\n');
    const diff = await diffFileCheckpoint(saved!.id);
    expect(diff).toContain('- line two');
    expect(diff).toContain('+ line changed');
    files.delete('/w/diff.txt');
    expect(await diffFileCheckpoint(saved!.id)).toMatch(/file is gone now/);
    await expect(diffFileCheckpoint('no-such-id')).rejects.toThrow(/no saved checkpoint/i);
  });
});
