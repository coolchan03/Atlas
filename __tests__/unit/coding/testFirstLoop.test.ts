import { runTestFirstLoop } from '../../../src/coding/testFirstLoop';

describe('test-first loop', () => {
  it('stops after the retry limit and reports the last failure', async () => {
    const calls: string[] = [];
    let runCount = 0;
    const runTests = async (command: string) => {
      calls.push(`test:${command}`);
      runCount += 1;
      return { passed: false, output: `FAIL attempt output (run ${runCount})` };
    };

    const result = await runTestFirstLoop({
      maxAttempts: 3,
      testCommand: 'npx jest __tests__/unit/coding',
      writeFailingTest: async () => {
        calls.push('write-test');
      },
      implement: async attempt => {
        calls.push(`implement:${attempt}`);
      },
      runTests,
    });

    expect(calls).toEqual([
      'write-test',
      'implement:1', 'test:npx jest __tests__/unit/coding',
      'implement:2', 'test:npx jest __tests__/unit/coding',
      'implement:3', 'test:npx jest __tests__/unit/coding',
    ]);
    expect(result).toEqual({ status: 'failed', attempts: 3, lastFailure: 'FAIL attempt output (run 3)', reason: 'limit' });
  });
});
