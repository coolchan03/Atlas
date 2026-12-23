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
  bindOutputStashJob, clearStash, hydrateOutputStash, outputStashHydrated, runReadToolOutput, stashOutput, stashedOutput,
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

    // The same tool call id maps to the same stored result after a restart.
    expect(stashOutput('read_file', text, 'call-stash-1')).toBe(id);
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
