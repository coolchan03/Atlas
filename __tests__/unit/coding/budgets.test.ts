import { checkBudgets } from '../../../src/coding/budgets';

describe('generated code budgets', () => {
  it('flags a generated file over budget and a run over the time budget', () => {
    const longFile = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
    const flags = checkBudgets({
      files: [{ path: 'src/gen.ts', content: longFile, summary: 'generated' }],
      fileBudget: { maxLines: 20, maxChars: 40_000 },
      run: { label: 'task-1', durationMs: 301_000 },
      runBudgetMs: 300_000,
    });

    expect(flags).toEqual([
      { kind: 'file-lines', subject: 'src/gen.ts', actual: 30, limit: 20 },
      { kind: 'run-time', subject: 'task-1', actual: 301_000, limit: 300_000 },
    ]);
  });
});
