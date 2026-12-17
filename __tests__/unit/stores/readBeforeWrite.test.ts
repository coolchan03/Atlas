/**
 * The chats and the projects are written whole on every change. A write must never replace the saved copy before it has been
 * read, or after reading it failed (an older build's data that this run could not open stays on the device untouched).
 */
import { readBeforeWrite } from '../../../src/stores/readBeforeWrite';

const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeStorage(saved: string | null) {
  const disk: { value: string | null } = { value: saved };
  let release!: () => void;
  let fail = false;
  const gate = new Promise<void>((r) => { release = r; });
  const inner = {
    getItem: jest.fn(async () => { await gate; if (fail) throw new Error('could not decrypt'); return disk.value; }),
    setItem: jest.fn(async (_name: string, value: string) => { disk.value = value; }),
    removeItem: jest.fn(async () => { disk.value = null; }),
  };
  return { disk, inner, release: () => release(), failReads: (on = true) => { fail = on; } };
}

describe('readBeforeWrite', () => {
  it('holds a write made while the saved copy is still loading until it has been read', async () => {
    const f = fakeStorage('{"saved":true}');
    const storage = readBeforeWrite(f.inner, 'chats');
    const read = storage.getItem('k') as Promise<string | null>;
    const write = storage.setItem('k', '{"new":true}') as Promise<void>;
    await flush();
    expect(f.inner.setItem).not.toHaveBeenCalled();
    f.release();
    await expect(read).resolves.toBe('{"saved":true}');
    await write;
    expect(f.inner.getItem.mock.invocationCallOrder[0]).toBeLessThan(f.inner.setItem.mock.invocationCallOrder[0]);
    expect(f.disk.value).toBe('{"new":true}');
  });

  it('never overwrites a saved copy that could not be read, and writes again after a successful read', async () => {
    const f = fakeStorage('{"olderBuild":["every chat"]}');
    f.failReads();
    f.release();
    const storage = readBeforeWrite(f.inner, 'chats');
    await expect(storage.getItem('k')).rejects.toThrow('could not decrypt');
    await storage.setItem('k', '{"conversations":[]}');
    expect(f.inner.setItem).not.toHaveBeenCalled();
    expect(f.disk.value).toBe('{"olderBuild":["every chat"]}');

    // The next read (persist.rehydrate) succeeds: the saved chats are back in memory and saving works again.
    f.failReads(false);
    await expect(storage.getItem('k')).resolves.toBe('{"olderBuild":["every chat"]}');
    await storage.setItem('k', '{"olderBuild":["every chat"],"new":1}');
    expect(f.disk.value).toBe('{"olderBuild":["every chat"],"new":1}');
  });

  it('writes straight away when nothing has been read yet, and still deletes on request', async () => {
    const f = fakeStorage(null);
    f.release();
    const storage = readBeforeWrite(f.inner, 'projects');
    await storage.setItem('k', 'v');
    expect(f.disk.value).toBe('v');
    await storage.removeItem('k');
    expect(f.disk.value).toBeNull();
  });
});
