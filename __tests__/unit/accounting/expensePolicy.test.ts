import {checkExpense, contractorThresholdFlags} from '../../../src/accounting/expensePolicy';

describe('expense policy and contractor threshold flags', () => {
  it('flags a missing receipt above the limit and a contractor over the threshold', () => {
    const policy = {receiptRequiredAbove: 2500};
    expect(checkExpense({id: 'e1', amount: 8000, hasReceipt: false}, policy)).toEqual([
      {id: 'e1', reason: 'missing-receipt'},
    ]);
    expect(checkExpense({id: 'e2', amount: 1000, hasReceipt: false}, policy)).toEqual([]);

    const flags = contractorThresholdFlags([
      {contractorId: 'ada', date: '2026-03-01', amount: 40000},
      {contractorId: 'ada', date: '2026-09-01', amount: 30000},
      {contractorId: 'ben', date: '2026-05-01', amount: 20000},
      {contractorId: 'ada', date: '2025-12-31', amount: 99999},
    ], '2026', 60000);
    expect(flags).toEqual([{contractorId: 'ada', total: 70000}]);
  });
});
