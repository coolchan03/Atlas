import {
  daysBetween, formatReconciliation, mapAccount, parseBankRows, parseLedgerEntries, reconcileLedger, reconcileStatementToLedger,
} from '../../../src/accounting/bankStatements/reconcileLedger';
import { processStatement } from '../../../src/accounting/bankStatements/processStatement';
import { emptyRules } from '../../../src/accounting/bankStatements/classify';
import { runWorkTool } from '../../../src/services/tools/workTools';

const bank = [
  { n: 1, date: '2026-12-02', description: 'PAYROLL ACME INC', cents: 250000, vendor: 'Acme Inc', category: 'Sales / income', categoryFrom: 'you', categorySure: true },
  { n: 2, date: '2026-12-03', description: 'GROCERY MART', cents: -8520, vendor: 'Grocery Mart', category: 'Meals', categorySure: true },
  { n: 3, date: '2026-12-05', description: 'COFFEE, THE SHOP', cents: -480, vendor: 'Coffee Shop', category: 'Meals', categorySure: true },
];

describe('bank to ledger reconciliation', () => {
  it('matches by amount and date window, maps accounts and reports no exceptions when everything lines up', () => {
    const ledger = [
      { id: 'L1', date: '2026-12-03', description: 'Acme payroll deposit', cents: 250000 },
      { id: 'L2', date: '2026-12-02', description: 'Grocery Mart meals', cents: -8520 },
      { id: 'L3', date: '2026-12-05', description: 'The Shop coffee', cents: -480 },
    ];
    const result = reconcileLedger(bank, ledger, {
      fileName: 'dec.pdf',
      accountRules: [{ match: 'Grocery', account: 'Groceries' }],
    });
    expect(result.matched.map((m) => [m.bankRow, m.ledgerId, m.differenceDays])).toEqual([[1, 'L1', 1], [2, 'L2', 1], [3, 'L3', 0]]);
    expect(result.exceptions).toEqual([]);
    expect(result.balanced).toBe(true);
    expect(result.differenceCents).toBe(0);
    expect(result.accountMap.find((a) => a.bankRow === 2)?.account).toBe('Groceries');
    expect(result.accountMap.find((a) => a.bankRow === 1)?.source).toBe('category');
    expect(result.report).toContain('# Bank reconciliation: dec.pdf');
    expect(result.report).toContain('Result: reconciled');
    expect(result.report).toContain('ledger L1');
    expect(result.csv).toContain('GROCERY MART');
    expect(result.csv).toContain('L2');
    expect(result.csv.split('\n')[0]).toBe('Bank row,Date,Description,Amount,Vendor,Category,Ledger account,Match status,Ledger id,Exceptions');
  });

  it('lists missing ledger entries, missing statement entries, amount and sign differences, duplicates and guessed values for review', () => {
    const messyBank = [
      ...bank,
      { n: 4, date: '2026-12-05', description: 'COFFEE, THE SHOP', cents: -480 }, // duplicate of row 3
      { n: 5, date: '2026-12-07', description: 'HARDWARE STORE', cents: -2000, signFrom: 'none', categoryFrom: 'guess', categorySure: false },
      { n: 6, date: '2026-12-08', description: 'SIGN ERROR', cents: 1500 },
    ];
    const ledger = [
      { id: 'L1', date: '2026-12-02', description: 'Acme payroll', cents: 250000 },
      { id: 'L2', date: '2026-12-03', description: 'Grocery Mart', cents: 8520 }, // wrong sign: bank has -85.20
      { id: 'L6', date: '2026-12-08', description: 'Sign error', cents: -1500 }, // wrong sign on the ledger
      { id: 'L9', date: '2026-12-09', description: 'Bank fee not in statement', cents: -1200 },
    ];
    const result = reconcileLedger(messyBank, ledger, { dateWindowDays: 2 });
    const kinds = result.exceptions.map((e) => `${e.kind}:${e.bankRow ?? e.ledgerId}`);
    expect(kinds).toContain('amount-differs:2');
    expect(kinds).toContain('amount-differs:6');
    expect(kinds).toContain('missing-from-ledger:3');
    expect(kinds).toContain('missing-from-ledger:4');
    expect(kinds).toContain('missing-from-ledger:5');
    expect(kinds).toContain('missing-from-statement:L9');
    expect(kinds).toContain('duplicate-suspect:4');
    expect(kinds.filter((k) => k === 'needs-review:5')).toHaveLength(2);
    expect(result.balanced).toBe(false);
    const signProblem = result.exceptions.find((e) => e.kind === 'amount-differs' && e.bankRow === 2);
    expect(signProblem?.evidence).toMatch(/bank row 2.*ledger L2/);
    expect(signProblem?.detail).toMatch(/bank shows -85\.20.*ledger entry L2 shows 85\.20/);
    expect(result.report).toContain('not fully reconciled');
    expect(result.report).toContain('[missing-from-ledger] row 3');
    expect(result.report).toContain('Every adjustment needs a person\'s review');
  });

  it('reconciles a processed statement result and keeps page and guess evidence in the csv', () => {
    const statement = processStatement({
      fileName: 'dec.pdf',
      pages: [{ source: 'text', text: 'Beginning balance $1,000.00\n12/02/2026 PAYROLL ACME INC 2,500.00\n12/03/2026 GROCERY MART -85.20\nEnding balance $3,414.80' }],
    }, emptyRules(), { year: 2026 });
    const result = reconcileStatementToLedger(statement, [
      { id: 'L1', date: '2026-12-02', description: 'Acme payroll', cents: 250000 },
      { id: 'L2', date: '2026-12-03', description: 'Grocery Mart', cents: -8520 },
    ]);
    expect(result.fileName).toBe('dec.pdf');
    expect(result.matched).toHaveLength(2);
    expect(result.exceptions.some((e) => e.kind === 'needs-review')).toBe(true);
    expect(result.csv).toMatch(/Grocery Mart/);
    expect(result.report).toContain('Matched: 2');
  });

  it('uses a date window and rejects invalid input with a clear message', () => {
    expect(daysBetween('2026-12-01', '2026-12-04')).toBe(3);
    expect(daysBetween('bad', '2026-12-04')).toBeNull();
    const result = reconcileLedger([{ date: '2026-12-01', description: 'A', cents: 100 }], [{ id: 'L1', date: '2026-12-10', description: 'A', cents: 100 }], { dateWindowDays: 3 });
    expect(result.exceptions[0].kind).toBe('missing-from-ledger');
    expect(result.exceptions[1].kind).toBe('missing-from-statement');
    expect(mapAccount({ description: 'x', date: '2026-12-01', cents: 1 })).toMatchObject({ source: 'unmapped' });
    expect(parseBankRows('[{"date":"2026-12-01","description":"A","amount":"12.50"}]')[0]).toMatchObject({ cents: 1250, n: 1 });
    expect(parseLedgerEntries('[{"id":"L1","date":"2026-12-01","description":"A","amount":"-4.80"}]')[0]).toMatchObject({ cents: -480, id: 'L1' });
    expect(() => parseBankRows('nope')).toThrow(/must be a JSON array/);
    expect(() => parseBankRows('[{"date":"2026-12-01"}]')).toThrow(/needs date, description and cents/);
  });

  it('is available through the work tool dispatcher', () => {
    const reply = runWorkTool('statement_reconcile', {
      bank_rows: JSON.stringify([{ date: '2026-12-01', description: 'A', cents: 100 }]),
      ledger: JSON.stringify([{ id: 'L1', date: '2026-12-01', description: 'A', cents: 100 }]),
      file_name: 'jan.pdf',
    });
    expect(reply).toContain('# Bank reconciliation: jan.pdf');
    expect(formatReconciliation(reconcileLedger([{ date: '2026-12-01', description: 'A', cents: 100 }], [{ id: 'L1', date: '2026-12-01', description: 'A', cents: 100 }]))).toContain('Account mapping: 0 mapped, 1 need review.');
  });
});
