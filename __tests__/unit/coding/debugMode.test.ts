import { runDebug, pathsInError, parseCauses } from '../../../src/coding/debugMode';

const causes = JSON.stringify({ causes: [{ cause: 'total() skips the last item', evidence: 'for (i = 0; i < n - 1' }, { cause: 'prices are strings', evidence: '"3" + "4"' }] });

describe('debug mode', () => {
  it('finds file paths in a stack trace', () => {
    expect(pathsInError('TypeError at src/cart.ts:12:5\n at ./lib/util.js:3\n at node_modules/x/y.js:1')).toEqual(['src/cart.ts', 'lib/util.js']);
  });

  it('reads causes and ignores a reply with none', () => {
    expect(parseCauses(causes)).toHaveLength(2);
    expect(parseCauses('no idea')).toEqual([]);
  });

  it('reproduces, fixes one cause at a time and stops when the tests pass', async () => {
    const runs = [{ passed: false, output: 'expected 7 got 3' }, { passed: false, output: 'expected 7 got 34' }, { passed: true, output: 'ok' }];
    const fixes: string[] = [];
    const text = await runDebug({ error: 'total is wrong in src/cart.ts', testCommand: 'cart' }, {
      ask: async () => causes, readFiles: async () => [], fix: async (t) => { fixes.push(t); return 'src/cart.ts: fixed'; },
      runTests: async () => runs.shift()!,
    });
    expect(fixes).toHaveLength(2);
    expect(fixes[0]).toContain('skips the last item');
    expect(text).toContain('Reproduced');
    expect(text).toContain('Proven: the tests in "cart" pass after the fix for cause 2');
  });

  it('changes nothing when the bug does not show in the tests', async () => {
    const fix = jest.fn();
    const text = await runDebug({ error: 'x', testCommand: 'cart' }, { ask: async () => causes, readFiles: async () => [], fix, runTests: async () => ({ passed: true, output: '' }) });
    expect(fix).not.toHaveBeenCalled();
    expect(text).toContain('Nothing was changed');
  });

  it('says the fix is not proven without a test suite', async () => {
    const text = await runDebug({ error: 'x' }, { ask: async () => causes, readFiles: async () => [], fix: async () => 'done' });
    expect(text).toContain('Not proven');
  });
});
