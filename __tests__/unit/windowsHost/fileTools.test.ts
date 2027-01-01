import {
  cleanWindowsPath, sameWindowsPath, runWindowsFileTool, windowsFileToolsAvailable,
  WINDOWS_FILE_TOOL_SPECS, WINDOWS_FILE_TOOL_IDS,
} from '../../../src/windowsHost/fileTools';

const key = (p: string): string => p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();

function fakeFs(initial: string[]) {
  const files = new Map<string, string>(initial.map((p) => [key(p), p]));
  const calls: Array<[string, ...string[]]> = [];
  const fs = {
    exists: async (p: string) => files.has(key(p)),
    move: async (from: string, to: string) => {
      calls.push(['move', from, to]);
      if (!files.has(key(from))) throw new Error('ENOENT');
      files.delete(key(from)); files.set(key(to), to);
    },
    copy: async (from: string, to: string) => {
      calls.push(['copy', from, to]);
      if (!files.has(key(from))) throw new Error('ENOENT');
      files.set(key(to), to);
    },
    mkdir: async (p: string) => { calls.push(['mkdir', p]); files.set(key(p), p); },
  };
  return { fs, files, calls };
}

afterEach(() => { delete (globalThis as any).atlasHost; });

describe('Windows file path checks', () => {
  it('accepts drive and virtual paths and refuses unsafe ones', () => {
    expect(cleanWindowsPath('C:\\Users\\Sam\\Invoices\\March.pdf', 'source')).toBe('C:\\Users\\Sam\\Invoices\\March.pdf');
    expect(cleanWindowsPath('/C:/Users/Sam/note.txt', 'source')).toBe('/C:/Users/Sam/note.txt');
    expect(() => cleanWindowsPath('C:notes.txt', 'source')).toThrow(/full source path starting with the drive/);
    expect(() => cleanWindowsPath('C:\\', 'folder')).toThrow(/drive root/);
    expect(() => cleanWindowsPath('notes.txt', 'source')).toThrow(/full source path/);
    expect(cleanWindowsPath('file:///C:/Users/Sam/note.txt', 'source')).toBe('/C:/Users/Sam/note.txt');
    expect(cleanWindowsPath('/atlas/files/report.txt', 'source')).toBe('/atlas/files/report.txt');
    expect(() => cleanWindowsPath('C:\\Users\\Sam\\..\\Secret\\x.txt', 'source')).toThrow(/\.\. are not allowed/);
    expect(() => cleanWindowsPath('C:\\Users\\Sam\\file.txt:stream', 'source')).toThrow(/colon/);
    expect(() => cleanWindowsPath('\\\\?\\C:\\x', 'source')).toThrow(/UNC and device paths/);
    expect(() => cleanWindowsPath('\\\\server\\share\\file.txt', 'source')).toThrow(/UNC and device paths/);
    expect(() => cleanWindowsPath('C:\\bad\\name\n.txt', 'source')).toThrow(/characters/);
    expect(() => cleanWindowsPath('', 'source')).toThrow(/Give the source path/);
    expect(() => cleanWindowsPath(undefined, 'folder')).toThrow(/Give the folder as a path/);
    expect(() => cleanWindowsPath('/', 'folder')).toThrow(/drive root/);
    expect(() => cleanWindowsPath(`C:\\${'a'.repeat(1100)}`, 'source')).toThrow(/too long/);
  });

  it('treats two Windows paths as the same place regardless of slashes or case', () => {
    expect(sameWindowsPath('C:\\Users\\Sam\\Invoices\\March.pdf', 'c:/users/sam/invoices/MARCH.PDF')).toBe(true);
    expect(sameWindowsPath('/C:/Users/Sam/Folder/', '/C:/Users/Sam/Folder')).toBe(true);
    expect(sameWindowsPath('C:\\Users\\Sam\\a.txt', 'C:\\Users\\Sam\\b.txt')).toBe(false);
  });
});

describe('Windows file tools', () => {
  it('lists move, copy and make folder tools for Windows only', () => {
    expect([...WINDOWS_FILE_TOOL_IDS].sort()).toEqual(['copy_file', 'create_folder', 'move_file']);
    for (const spec of WINDOWS_FILE_TOOL_SPECS) {
      expect(spec.windowsOnly).toBe(true);
      expect(spec.description).toMatch(/Ask the person first/);
    }
    expect(windowsFileToolsAvailable()).toBe(false);
    (globalThis as any).atlasHost = { fsRaw: fakeFs([]).fs };
    expect(windowsFileToolsAvailable()).toBe(true);
  });

  it('moves a file only when the source exists and the destination is new, then confirms both paths', async () => {
    const { fs, files, calls } = fakeFs(['C:\\Users\\Sam\\Downloads\\report.pdf', 'C:\\Users\\Sam\\Documents\\old.pdf']);
    (globalThis as any).atlasHost = { fsRaw: fs };
    await expect(runWindowsFileTool('move_file', { from: 'C:\\Users\\Sam\\Downloads\\report.pdf', to: 'C:\\Users\\Sam\\Documents\\report.pdf' }))
      .resolves.toBe('Moved C:\\Users\\Sam\\Downloads\\report.pdf to C:\\Users\\Sam\\Documents\\report.pdf.');
    expect(files.has(key('C:\\Users\\Sam\\Downloads\\report.pdf'))).toBe(false);
    expect(files.has(key('C:\\Users\\Sam\\Documents\\report.pdf'))).toBe(true);
    expect(calls).toEqual([['move', 'C:\\Users\\Sam\\Downloads\\report.pdf', 'C:\\Users\\Sam\\Documents\\report.pdf']]);

    // An existing destination is never overwritten.
    await expect(runWindowsFileTool('move_file', { from: 'C:\\Users\\Sam\\Documents\\report.pdf', to: 'C:\\Users\\Sam\\Documents\\old.pdf' }))
      .rejects.toThrow(/already exists.*never overwrites/);
    expect(calls).toHaveLength(1);

    // A missing source is refused before the host is called.
    await expect(runWindowsFileTool('move_file', { from: 'C:\\Users\\Sam\\missing.txt', to: 'C:\\Users\\Sam\\new.txt' }))
      .rejects.toThrow(/source was not found/);
    await expect(runWindowsFileTool('move_file', { from: 'C:\\Users\\Sam\\Documents\\old.pdf', to: 'c:/users/sam/documents/OLD.pdf' }))
      .rejects.toThrow(/same path/);
    expect(calls).toHaveLength(1);
  });

  it('copies a file and leaves the original in place, and reports an unconfirmed result honestly', async () => {
    const { fs, files } = fakeFs(['C:\\Users\\Sam\\a.txt']);
    (globalThis as any).atlasHost = { fsRaw: fs };
    await expect(runWindowsFileTool('copy_file', { from: 'C:\\Users\\Sam\\a.txt', to: 'C:\\Users\\Sam\\b.txt' }))
      .resolves.toBe('Copied C:\\Users\\Sam\\a.txt to C:\\Users\\Sam\\b.txt.');
    expect(files.has(key('C:\\Users\\Sam\\a.txt'))).toBe(true);
    expect(files.has(key('C:\\Users\\Sam\\b.txt'))).toBe(true);

    // A host whose exists check never sees the new file gets a plain "could not be confirmed" sentence.
    const noReadback = {
      move: async () => undefined,
      copy: async () => undefined,
      mkdir: async () => undefined,
      exists: async () => false,
    };
    (globalThis as any).atlasHost = { fsRaw: { ...noReadback, exists: async (p: string) => p.endsWith('a.txt') } };
    await expect(runWindowsFileTool('copy_file', { from: 'C:\\Users\\Sam\\a.txt', to: 'C:\\Users\\Sam\\b.txt' }))
      .resolves.toMatch(/could not be confirmed/);
  });

  it('reopens a folder the person picked earlier through the host grant list before using it', async () => {
    const { fs, files } = fakeFs([]);
    const granted: string[] = [];
    (globalThis as any).atlasHost = {
      fsRaw: fs,
      grantFolder: async (dir: string) => {
        granted.push(dir);
        return { ok: dir === 'C:\\Users\\Sam' };
      },
    };
    await expect(runWindowsFileTool('create_folder', { path: 'C:\\Users\\Sam\\Invoices 2027' }))
      .resolves.toBe('Created the folder C:\\Users\\Sam\\Invoices 2027.');
    expect(granted[0]).toBe('C:\\Users\\Sam');
    expect(files.has(key('C:\\Users\\Sam\\Invoices 2027'))).toBe(true);

    const moveGranted: string[] = [];
    const second = fakeFs(['C:\\Users\\Sam\\Downloads\\a.txt']);
    (globalThis as any).atlasHost = {
      fsRaw: second.fs,
      grantFolder: async (dir: string) => { moveGranted.push(dir); return { ok: dir === 'C:\\Users\\Sam' }; },
    };
    await runWindowsFileTool('move_file', { from: 'C:\\Users\\Sam\\Downloads\\a.txt', to: 'C:\\Users\\Sam\\Documents\\a.txt' });
    expect(moveGranted).toContain('C:\\Users\\Sam\\Downloads');
    expect(moveGranted).toContain('C:\\Users\\Sam');
    // A virtual Atlas path needs no folder grant.
    const third = fakeFs([]);
    const atlasGrants: string[] = [];
    (globalThis as any).atlasHost = { fsRaw: third.fs, grantFolder: async (dir: string) => { atlasGrants.push(dir); return { ok: false }; } };
    await runWindowsFileTool('create_folder', { path: '/atlas/files/new' });
    expect(atlasGrants).toEqual([]);
  });

  it('makes a folder, refuses a taken name, and refuses when the Windows host is missing', async () => {
    const { fs, files, calls } = fakeFs([]);
    (globalThis as any).atlasHost = { fsRaw: fs };
    await expect(runWindowsFileTool('create_folder', { path: 'C:\\Users\\Sam\\Invoices 2027' }))
      .resolves.toBe('Created the folder C:\\Users\\Sam\\Invoices 2027.');
    expect(files.has(key('C:\\Users\\Sam\\Invoices 2027'))).toBe(true);
    await expect(runWindowsFileTool('create_folder', { path: 'C:\\Users\\Sam\\Invoices 2027' }))
      .rejects.toThrow(/already exists/);
    expect(calls).toHaveLength(1);
    await expect(runWindowsFileTool('delete_everything', {})).rejects.toThrow(/Unknown Windows file tool/);

    delete (globalThis as any).atlasHost;
    await expect(runWindowsFileTool('create_folder', { path: '/atlas/files/new' })).rejects.toThrow(/only in the Windows app/);
  });
});
