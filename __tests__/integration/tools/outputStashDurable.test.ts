const mockFiles = new Map<string, string>();
jest.mock('react-native-fs', () => ({
  DocumentDirectoryPath: '/mock/documents',
  exists: jest.fn((path: string) => Promise.resolve(mockFiles.has(path))),
  mkdir: jest.fn(() => Promise.resolve()),
  writeFile: jest.fn((path: string, data: string) => { mockFiles.set(path, data); return Promise.resolve(); }),
  readFile: jest.fn((path: string) => mockFiles.has(path) ? Promise.resolve(mockFiles.get(path)!) : Promise.reject(new Error('ENOENT'))),
  unlink: jest.fn((path: string) => {
    for (const key of [...mockFiles.keys()]) if (key === path || key.startsWith(`${path}/`)) mockFiles.delete(key);
    return Promise.resolve();
  }),
}));

import {
  bindOutputStashJob, clearStash, hydrateOutputStash, outputStashHydrated, outputStashStatus, runReadToolOutput, stashOutput, stashedOutput,
} from '../../../src/services/tools/outputStash';

describe('durable large tool results (A06)', () => {
  beforeEach(() => {
    mockFiles.clear();
    clearStash();
  });

  it('writes a result to durable storage with its job id and loads it again after the memory copy is gone', async () => {
    bindOutputStashJob('job-stash-1');
    const text = `${'line of a long report\n'.repeat(400)}TOTAL owed 42`;
    const id = stashOutput('read_file', text, 'call-stash-1');
    bindOutputStashJob(undefined);
    expect(id).toMatch(/^out-\d+$/);
    // Let the queued write finish; the result is still in memory from the session copy.
    await hydrateOutputStash({ jobId: 'job-stash-1' });
    expect(runReadToolOutput({ id, query: 'total owed' })).toContain('TOTAL owed 42');

    // Simulate an app restart: in-memory data is gone, storage stays. Hydration loads the job's results.
    clearStash();
    expect(stashedOutput(id)).toBeUndefined();
    expect(() => runReadToolOutput({ id, offset: 0 })).toThrow('No kept result');
    expect(await hydrateOutputStash({ jobId: 'job-stash-1' })).toBe(1);
    expect(outputStashHydrated()).toBe(true);
    expect(stashedOutput(id)?.text).toContain('TOTAL owed 42');
    expect(runReadToolOutput({ id, offset: 0 })).toContain('Next: offset 8000');
    // Retention and encryption state are explicit for a durable entry.
    expect(outputStashStatus(id)).toMatchObject({ durable: true, retention: 'durable', sensitive: false, encryption: 'none' });
    expect(outputStashStatus(id)?.persistedAt).toBeGreaterThan(0);

    // The same tool call id maps to the same stored result after a restart.
    expect(stashOutput('read_file', text, 'call-stash-1')).toBe(id);
  });

  it('refuses durable plaintext for a sensitive result when device encryption is unavailable', async () => {
    const secretText = `rows\napi_key=sk-live-secret-value\n${'x'.repeat(200)}`;
    const id = stashOutput('email', secretText, 'call-secret');
    await hydrateOutputStash();
    const status = outputStashStatus(id);
    expect(status).toMatchObject({ durable: false, retention: 'session', sensitive: true, encryption: 'refused' });
    expect(status?.refusedReason).toContain('Device encryption is unavailable');
    expect([...mockFiles.keys()].some((path) => path.includes(id))).toBe(false);
    // The session copy still works and says plainly that it will not be saved.
    expect(runReadToolOutput({ id, offset: 0 })).toContain('Not saved for recovery');
    expect(runReadToolOutput({ id, query: 'api_key' })).toContain('Not saved for recovery');
    // After a restart nothing sensitive comes back from disk.
    clearStash();
    expect(await hydrateOutputStash()).toBe(0);
    expect(stashedOutput(id)).toBeUndefined();
  });

  it('marks an explicit sensitive flag as refused without relying on text patterns', async () => {
    const id = stashOutput('read_file', 'ordinary looking notes', { callId: 'call-explicit', sensitive: true });
    expect(outputStashStatus(id)).toMatchObject({ sensitive: true, encryption: 'refused', durable: false });
  });

  it('can load one exact result id for a recovered job even when it is not the newest entry', async () => {
    bindOutputStashJob('job-old');
    const wanted = stashOutput('run_shell', 'old log with marker NEEDLE-77', 'call-old');
    bindOutputStashJob('job-new');
    for (let i = 0; i < 5; i += 1) stashOutput('read_file', `newer result ${i}`, `call-new-${i}`);
    bindOutputStashJob(undefined);
    await hydrateOutputStash({ jobId: 'job-new' });
    clearStash();
    expect(await hydrateOutputStash({ ids: [wanted] })).toBe(1);
    expect(runReadToolOutput({ id: wanted, query: 'needle-77' })).toContain('NEEDLE-77');
  });
});
