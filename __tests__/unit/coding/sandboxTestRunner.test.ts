import { runSuiteTests, verdictOf } from '../../../src/coding/sandboxTestRunner';
import { runSavedSuite } from '../../../src/services/sandbox/sandboxTools';

jest.mock('../../../src/services/sandbox/sandboxTools', () => ({ runSavedSuite: jest.fn() }));

describe('suite verdict', () => {
  it('passes only when every case passes', () => {
    expect(verdictOf('PASS a\nPASS b\n2 of 2 passed.\nCHECKS PASSED').passed).toBe(true);
    expect(verdictOf('PASS a\nFAIL b: boom\n1 of 2 passed.').passed).toBe(false);
  });

  it('fails a report with no count line', () => {
    expect(verdictOf('The code failed.').passed).toBe(false);
  });
});

describe('runSuiteTests', () => {
  beforeEach(() => jest.clearAllMocks());

  it('runs the named suite on the phone and returns its verdict', async () => {
    (runSavedSuite as jest.Mock).mockResolvedValue('PASS total\n1 of 1 passed.');
    const result = await runSuiteTests(' totals ');
    expect(runSavedSuite).toHaveBeenCalledWith('totals');
    expect(result.passed).toBe(true);
  });

  it('reports a missing suite as a failed run with its message', async () => {
    (runSavedSuite as jest.Mock).mockRejectedValue(new Error('There is no saved suite called "totals".'));
    const result = await runSuiteTests('totals');
    expect(result.passed).toBe(false);
    expect(result.output).toContain('no saved suite');
  });

  it('asks for a suite name when none is given', async () => {
    const result = await runSuiteTests('   ');
    expect(runSavedSuite).not.toHaveBeenCalled();
    expect(result).toEqual({ passed: false, output: 'Name a saved test suite as the test command.' });
  });
});
