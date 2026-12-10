import { budgetViolations } from '../../../src/utils/budgets';

describe('size and speed budgets', () => {
  const budgets = [
    { name: 'apkMb', max: 100 },
    { name: 'coldStartMs', max: 3000 },
    { name: 'bundleKb', max: 9000 },
  ];

  it('reports only the values over budget, and a missing value as a violation', () => {
    const v = budgetViolations({ apkMb: 101, coldStartMs: 2500 }, budgets);
    expect(v).toEqual([
      { name: 'apkMb', measured: 101, max: 100 },
      { name: 'bundleKb', measured: null, max: 9000 },
    ]);
  });

  it('passes a value exactly at its budget', () => {
    expect(budgetViolations({ apkMb: 100, coldStartMs: 3000, bundleKb: 8000 }, budgets)).toEqual([]);
  });
});
