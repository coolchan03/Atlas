import { runTestFirstLoop } from '../../../src/coding/testFirstLoop';

const base = { testCommand: 't', writeFailingTest: async () => {}, implement: async () => {} };

describe('the test-first loop stops when a change moves nothing', () => {
  it('stops on the second identical failure, even with attempts left', async () => {
    let runs = 0;
    const result = await runTestFirstLoop({ ...base, maxAttempts: 5, runTests: async () => { runs++; return { passed: false, output: 'Expected 2\n  Received 3' }; } });
    expect(runs).toBe(2);
    expect(result).toMatchObject({ status: 'failed', attempts: 2, reason: 'same-failure' });
  });
  it('keeps going while the failure changes, and stops at the limit', async () => {
    let runs = 0;
    const result = await runTestFirstLoop({ ...base, maxAttempts: 3, runTests: async () => ({ passed: false, output: `failure ${++runs}` }) });
    expect(result).toMatchObject({ status: 'failed', attempts: 3, reason: 'limit' });
  });
  it('passes when a later run passes', async () => {
    let runs = 0;
    const result = await runTestFirstLoop({ ...base, maxAttempts: 3, runTests: async () => (++runs === 2 ? { passed: true, output: '' } : { passed: false, output: 'no' }) });
    expect(result).toEqual({ status: 'passed', attempts: 2 });
  });
});
