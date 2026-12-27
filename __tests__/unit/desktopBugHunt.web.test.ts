/** Web file/path fixes: large base64, folder picks, safe local copies, and opening documents on Windows. */
const mockBackend: any = {};
jest.mock('../../web/src/host/fs', () => ({
  fs: () => mockBackend,
  norm: (p: string) => p.replace(/^file:\/\//, ''),
  baseName: (p: string) => p.split('/').pop() || '',
  dirName: (p: string) => p.slice(0, p.lastIndexOf('/')) || '/',
}));
jest.mock('../../web/src/host/files', () => ({
  pickFiles: jest.fn(),
  saveToUser: jest.fn(),
  blobUrlFor: jest.fn(async () => 'blob:mock'),
}));

const { pickFiles } = require('../../web/src/host/files');
const { bytesToBase64 } = require('../../web/src/shims/image-picker');
const { keepLocalCopy, pickDirectory } = require('../../web/src/shims/documents-picker');
const { viewDocument } = require('../../web/src/shims/documents-viewer');

const mockPickFiles = pickFiles as jest.Mock;
const clean = (p: string) => p.replace(/^file:\/\//, '');
const files = new Map<string, Uint8Array>();

beforeEach(() => {
  files.clear();
  for (const k of Object.keys(mockBackend)) delete mockBackend[k];
  mockBackend.mkdir = jest.fn(async () => undefined);
  mockBackend.writeFile = jest.fn(async (p: string, d: Uint8Array | string) => {
    files.set(clean(p), typeof d === 'string' ? new TextEncoder().encode(d) : d);
  });
  mockBackend.readFile = jest.fn(async (p: string) => files.get(clean(p)) ?? new Uint8Array());
  mockBackend.copy = jest.fn(async (from: string, to: string) => {
    const data = files.get(clean(from));
    if (data) files.set(clean(to), data.slice());
  });
});

afterEach(() => {
  delete (globalThis as any).atlasHost;
  delete (globalThis as any).window;
});

describe('web file handling fixes', () => {
  it('encodes a large picture to base64 without overflowing the call stack', () => {
    const bytes = new Uint8Array(120_000);
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = (i * 31) % 256;
    const b64 = bytesToBase64(bytes);
    expect(Buffer.from(b64, 'base64').equals(Buffer.from(bytes))).toBe(true);
  });

  it('returns the picked folder itself, not its parent or a nested folder', async () => {
    mockPickFiles.mockResolvedValueOnce([{
      uri: 'file:///atlas/cache/picked/ab/sub/x.txt', name: 'x.txt', type: null, size: 1,
      path: '/atlas/cache/picked/ab/sub/x.txt', root: '/atlas/cache/picked/ab',
    }]);
    expect(await pickDirectory()).toEqual({ uri: 'file:///atlas/cache/picked/ab' });
    mockPickFiles.mockResolvedValueOnce([{
      uri: 'file:///C:/Docs/MyFolder', name: 'MyFolder', type: null, size: 0,
      path: '/C:/Docs/MyFolder', root: '/C:/Docs/MyFolder',
    }]);
    expect(await pickDirectory()).toEqual({ uri: 'file:///C:/Docs/MyFolder' });
  });

  it('keeps local copies apart and stops a file name from adding folders', async () => {
    files.set('/atlas/cache/picked/test/a.txt', new TextEncoder().encode('hello'));
    const out = await keepLocalCopy({ files: [
      { uri: 'file:///atlas/cache/picked/test/a.txt', fileName: '../evil/notes.txt' },
      { uri: 'file:///atlas/cache/picked/test/a.txt', fileName: '../evil/notes.txt' },
    ] });
    expect(out.every((r: { status?: string }) => r.status === 'success')).toBe(true);
    const paths = out.map((r: { localUri?: string }) => String(r.localUri));
    expect(new Set(paths).size).toBe(2);
    for (const p of paths) {
      expect(p.startsWith('file:///atlas/files/')).toBe(true);
      expect(p).not.toContain('..');
      expect(p).not.toContain('/evil/');
      expect(new TextDecoder().decode(files.get(clean(p)))).toBe('hello');
    }
  });

  it('opens a document in its Windows app instead of a blocked browser window', async () => {
    const ext = jest.fn(async () => ({ opened: true }));
    (globalThis as any).atlasHost = { ext };
    await viewDocument({ uri: 'file:///atlas/files/report.pdf', mimeType: 'application/pdf' });
    expect(ext).toHaveBeenCalledWith('file:open', { path: '/atlas/files/report.pdf' });
    const open = jest.fn();
    delete (globalThis as any).atlasHost;
    (globalThis as any).window = { open };
    await viewDocument({ uri: 'file:///atlas/files/report.pdf' });
    expect(open).toHaveBeenCalledWith('blob:mock', '_blank', 'noopener');
  });
});

export {};
