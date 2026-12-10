import {forecastFromBook} from '../../../src/accounting/cashInputs';
import {forecastRange} from '../../../src/accounting/cashForecast';
import type {LedgerBook} from '../../../src/accounting/book';

const book = {
  format: 'xml',
  rootId: 'root',
  accounts: [
    {id: 'ar', name: 'Receivable', type: 'RECEIVABLE', parentId: 'root', commodity: 'CURRENCY:USD'},
    {id: 'ap', name: 'Payable', type: 'PAYABLE', parentId: 'root', commodity: 'CURRENCY:USD'},
  ],
  transactions: [
    // Invoice INV-7 for 500.00, dated 2026-11-20, unpaid. Due 2026-12-20 on 30-day terms.
    {id: 't1', date: '2026-11-20', description: 'Invoice', currency: 'USD', splits: [
      {id: 's1', accountId: 'ar', value: '50000/100', quantity: '50000/100', memo: 'INV:INV-7', reconciled: 'n'},
    ]},
    // Bill BILL-3 for 120.00, dated 2026-11-01. 60.00 paid on 2026-11-15, so 60.00 is still owed. Due 2026-12-01.
    {id: 't2', date: '2026-11-01', description: 'Bill', currency: 'USD', splits: [
      {id: 's2', accountId: 'ap', value: '-12000/100', quantity: '-12000/100', memo: 'BILL:BILL-3', reconciled: 'n'},
    ]},
    {id: 't3', date: '2026-11-15', description: 'Part payment', currency: 'USD', splits: [
      {id: 's3', accountId: 'ap', value: '6000/100', quantity: '6000/100', memo: 'PAY:BILL-3', reconciled: 'n'},
    ]},
  ],
  ignoredTemplates: 0,
} as unknown as LedgerBook;

it('feeds open invoices and open bills from the ledger into the cash range', () => {
  const input = forecastFromBook(book, {asOf: '2026-12-10', openingCash: 100000, weeks: 2, lateDays: 0, costSpread: 0});
  expect(input.receivables).toEqual([{id: 'INV-7', dueDate: '2026-12-20', amount: 50000}]);
  expect(input.bills).toEqual([{id: 'BILL-3', dueDate: '2026-12-01', amount: 6000}]);

  const points = forecastRange(input);
  // The overdue bill is still owed at the first week end; the invoice lands on 2026-12-20, in week two.
  expect(points[0].high).toBe(100000 - 6000);
  expect(points[1].high).toBe(100000 - 6000 + 50000);
});
