import {parseBankCsv} from '../../../src/accounting/bankImport';
import {reconcileBank} from '../../../src/accounting/bankReconcile';

describe('bank reconciliation', () => {
  it('lists an unmatched bank line and an unmatched ledger entry', () => {
    const bank = parseBankCsv([
      'Date,Amount,Description',
      '2026-12-03,-42.10,ACME HARDWARE',
      '2026-12-05,-19.99,UNKNOWN CHARGE',
    ].join('\n'));
    const ledger = [
      {id: 'gl-1', date: '2026-12-04', amount: -4210},
      {id: 'gl-2', date: '2026-12-20', amount: -500},
    ];

    const result = reconcileBank(bank, ledger);

    expect(result.matched).toEqual([{bankId: 'bank-0', ledgerId: 'gl-1'}]);
    expect(result.unmatchedBank.map((l) => l.description)).toEqual(['UNKNOWN CHARGE']);
    expect(result.unmatchedLedger.map((e) => e.id)).toEqual(['gl-2']);
    expect(result.difference).toBe(-1999 - -500);
  });
});
