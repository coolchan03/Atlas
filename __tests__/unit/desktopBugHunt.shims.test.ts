/** Web shim fixes: corrupt secrets, whisper audio data, download cancel during retry, and zip path safety. */
const mockFs: any = {};
jest.mock('../../web/src/host/fs', () => ({
  fs: () => mockFs,
  norm: (p: string) => p.replace(/^file:\/\//, ''),
  dirName: (p: string) => p.slice(0, p.lastIndexOf('/')) || '/',
  baseName: (p: string) => p.split('/').pop() || '',
}));
const mockDownload = jest.fn();
jest.mock('../../web/src/host/download', () => ({
  downloadToFile: (...args: any[]) => mockDownload(...args),
}));
jest.mock('../../web/src/host/busy', () => ({ setBusy: jest.fn(), setTaskbarProgress: jest.fn() }));
jest.mock('../../web/src/engines/llm/webgpuCatalog', () => ({ webgpuIdFromUrl: () => null }));
jest.mock('../../web/src/engines/llm/webgpuBackend', () => ({ loadWebLlm: jest.fn(), writeWebLlmMarker: jest.fn() }));
jest.mock('../../web/src/engines/stt/whisper', () => ({
  whisperIdFor: () => null, hfModelFor: jest.fn(), loadWhisper: jest.fn(), writeMarker: jest.fn(),
  readMarker: jest.fn(async () => ({ id: 'tiny', model: 'tiny.onnx' })),
  decodeTo16k: jest.fn(async () => new Float32Array(8)),
  transcribe: jest.fn(async () => ({ result: 'hello', segments: [] })),
}));
jest.mock('../../web/src/shims/react-native-fs', () => ({ hash: jest.fn() }));
jest.mock('fflate', () => ({ zipSync: jest.fn(() => new Uint8Array([1])), unzipSync: jest.fn(() => ({})), strToU8: jest.fn((s: string) => new TextEncoder().encode(s)) }), { virtual: true });

const { getGenericPassword } = require('../../web/src/shims/keychain');
const { initWhisper } = require('../../web/src/shims/whisper-rn');

beforeEach(() => {
  for (const k of Object.keys(mockFs)) delete mockFs[k];
  mockFs.mkdir = jest.fn(async () => undefined);
  mockFs.writeFile = jest.fn(async () => undefined);
  mockFs.readFile = jest.fn(async () => new Uint8Array(8));
  mockFs.unlink = jest.fn(async () => undefined);
  mockFs.stat = jest.fn(async (p: string) => ({ path: p, name: p.split('/').pop() || '', size: 16, isFile: true, isDirectory: false, mtime: 0, ctime: 0 }));
  mockFs.usage = jest.fn(async () => ({ used: 0, quota: 1024 ** 3 }));
  mockDownload.mockReset();
});

afterEach(() => {
  delete (globalThis as any).atlasHost;
  delete (globalThis as any).window;
  delete (globalThis as any).localStorage;
});

describe('web shim fixes', () => {
  it('treats a damaged saved secret as missing instead of throwing', async () => {
    const store: Record<string, string> = { 'atlas.kc.default': '{not json' };
    (globalThis as any).atlasHost = { secrets: { get: async (k: string) => store[k] ?? null } };
    expect(await getGenericPassword()).toBe(false);
    store['atlas.kc.default'] = JSON.stringify({ username: 'me', password: 'pw' });
    expect(await getGenericPassword()).toMatchObject({ username: 'me', password: 'pw' });
  });

  it('writes the given audio bytes before transcribing them', async () => {
    const ctx = await initWhisper({ filePath: '/atlas/files/models/tiny.bin' });
    const data = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]).buffer;
    const job = ctx.transcribeData(data, {});
    await expect(job.promise).resolves.toMatchObject({ result: 'hello' });
    const written = mockFs.writeFile.mock.calls[0];
    expect(written[0]).toMatch(/^\/atlas\/cache\/whisper-.*\.wav$/);
    expect(Array.from(written[1] as Uint8Array)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(mockFs.readFile).toHaveBeenCalledWith(written[0]);
    expect(mockFs.unlink).toHaveBeenCalledWith(written[0]);
  });

  it('does not retry a download cancelled while it waits to try again', async () => {
    jest.useFakeTimers();
    try {
      (globalThis as any).window = { addEventListener: jest.fn() };
      (globalThis as any).localStorage = { getItem: () => null, setItem: jest.fn() };
      mockDownload.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      require('../../web/src/native/downloadManager');
      const registry = require('../../web/src/native/registry');
      const dm = registry.NativeModules.DownloadManagerModule;
      const started = await dm.startDownload({ url: 'https://example.test/model.gguf', fileName: 'model.gguf', modelId: 'm1', totalBytes: 100 });
      await Promise.resolve();
      expect(mockDownload).toHaveBeenCalledTimes(1);
      await dm.cancelDownload(started.downloadId);
      await jest.advanceTimersByTimeAsync(5000);
      expect(mockDownload).toHaveBeenCalledTimes(1);
      expect(await dm.getActiveDownloads()).toEqual([]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('refuses zip entries that try to leave the target folder', async () => {
    const { safeZipEntry, unzip } = require('../../web/src/shims/zip-archive');
    expect(safeZipEntry('docs/readme.txt')).toBe('docs/readme.txt');
    expect(() => safeZipEntry('../outside.txt')).toThrow(/unsafe file name/);
    expect(() => safeZipEntry('docs/../../outside.txt')).toThrow(/unsafe file name/);
    expect(() => safeZipEntry('/absolute.txt')).toThrow(/unsafe file name/);
    expect(() => safeZipEntry('C:\\Windows\\evil.txt')).toThrow(/unsafe file name/);
    expect(safeZipEntry('folder/')).toBe('folder');

    const fflate = require('fflate');
    mockFs.readFile = jest.fn(async () => new Uint8Array([1]));
    fflate.unzipSync.mockReturnValueOnce({ '../evil.txt': new Uint8Array([1]) });
    await expect(unzip('/atlas/files/test.zip', '/atlas/files/out')).rejects.toThrow(/unsafe file name/);
    expect(mockFs.writeFile).not.toHaveBeenCalled();
    fflate.unzipSync.mockReturnValueOnce({ 'docs/': new Uint8Array(0), 'docs/a.txt': new Uint8Array([7]) });
    await expect(unzip('/atlas/files/test.zip', '/atlas/files/out')).resolves.toBe('/atlas/files/out');
    expect(mockFs.mkdir).toHaveBeenCalledWith('/atlas/files/out/docs');
    expect(mockFs.writeFile).toHaveBeenCalledWith('/atlas/files/out/docs/a.txt', new Uint8Array([7]));
  });
});

export {};
