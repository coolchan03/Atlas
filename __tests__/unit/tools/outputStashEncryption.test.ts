const mockFiles = new Map<string, string>();
let mockWriteFails = false;
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock/docs',
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdir: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn((path: string, data: string) => {
    if (mockWriteFails) return Promise.reject(new Error('disk full'));
    mockFiles.set(path, data);
    return Promise.resolve();
  }),
  readFile: jest.fn((path: string) => mockFiles.has(path) ? Promise.resolve(mockFiles.get(path)!) : Promise.reject(new Error('ENOENT'))),
  unlink: jest.fn((path: string) => { mockFiles.delete(path); return Promise.resolve(); }),
}));

jest.mock('../../../src/longrun/encryptedStorage', () => ({
  longRunEncryptionAvailable: jest.fn(() => true),
  isSealedLongRun: jest.fn((raw: string) => raw.startsWith('sealed:')),
  sealLongRun: jest.fn(async (_context: string, value: string) => `sealed:${Buffer.from(value).toString('base64')}`),
  openLongRun: jest.fn(async (_context: string, raw: string) => raw.startsWith('sealed:') ? Buffer.from(raw.slice('sealed:'.length), 'base64').toString('utf8') : raw),
}));

import {
  clearStash, hydrateOutputStash, outputStashStatus, runReadToolOutput, stashOutput, stashedOutput,
} from '../../../src/services/tools/outputStash';

describe('output stash encryption and failure state (N08)', () => {
  beforeEach(() => {
    mockFiles.clear();
    mockWriteFails = false;
    clearStash();
  });

  it('encrypts a sensitive result when device encryption is available and records the device state', async () => {
    const text = `long report with api_key=sk-live-secret-value\n${'line '.repeat(200)}`;
    const id = stashOutput('read_file', text, 'call-encrypted');
    await hydrateOutputStash();
    const status = outputStashStatus(id);
    expect(status).toMatchObject({ durable: true, retention: 'durable', sensitive: true, encryption: 'device' });
    const stored = [...mockFiles.entries()].find(([path]) => path.includes(id));
    expect(stored?.[1].startsWith('sealed:')).toBe(true);
    expect(stored?.[1]).not.toContain('api_key');
    // The index is encrypted too, so a sensitive result is never listed in plaintext.
    expect(mockFiles.get('/mock/docs/tool-outputs/index.vault')?.startsWith('sealed:')).toBe(true);
    expect(runReadToolOutput({ id, query: 'api_key' })).toContain('api_key=sk-live-secret-value');

    clearStash();
    expect(stashedOutput(id)).toBeUndefined();
    expect(await hydrateOutputStash({ ids: [id] })).toBe(1);
    expect(outputStashStatus(id)).toMatchObject({ durable: true, encryption: 'device', sensitive: true });
    expect(runReadToolOutput({ id, offset: 0 })).toContain('api_key');
  });

  it('reports a storage failure clearly and keeps the session copy readable', async () => {
    mockWriteFails = true;
    const id = stashOutput('read_file', `ordinary long text ${'x'.repeat(100)}`, 'call-fail');
    await hydrateOutputStash();
    const status = outputStashStatus(id);
    expect(status).toMatchObject({ durable: false, retention: 'session' });
    expect(status?.persistError).toContain('disk full');
    expect(runReadToolOutput({ id, offset: 0 })).toContain('Not saved for recovery');
    expect(runReadToolOutput({ id, offset: 0 })).toContain('disk full');
    expect(stashedOutput(id)?.text).toContain('ordinary long text');
    clearStash();
    expect(await hydrateOutputStash()).toBe(0);
  });
});
