import { decodeBook } from '../../../src/accounting/book';
import { ledgerReport } from '../../../src/accounting/reports';
import { taxPeriodSummary } from '../../../src/accounting/taxPeriodSummary';

const gid = (n: number) => n.toString(16).padStart(32, '0');
const root = gid(1), bank = gid(2), sales = gid(3), rent = gid(4), vat = gid(5), currency = 'CURRENCY:USD';
const account = (id: string, name: string, type: string) => ({ id, name, type, commodity: currency, parentId: root });
const split = (id: number, accountId: string, value: string) => ({ id: gid(id), accountId, value, quantity: value, memo: '', reconciled: 'n' });
const tx = (id: number, date: string, splits: ReturnType<typeof split>[]) => ({ id: gid(id), date, description: 'Entry', currency, splits });
const book = (transactions: unknown[]) => decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts: [
  { id: root, name: 'Root', type: 'ROOT', commodity: '', parentId: '' }, account(bank, 'Checking', 'BANK'), account(sales, 'Sales', 'INCOME'),
  account(rent, 'Rent', 'EXPENSE'), account(vat, 'VAT', 'LIABILITY'),
], transactions }));
const december = { from: '2026-12-01', through: '2026-12-31' };
const sample = () => book([
  tx(10, '2026-12-03', [split(11, bank, '110/1'), split(12, sales, '-100/1'), split(13, vat, '-10/1')]),
  tx(20, '2026-12-09', [split(21, rent, '40/1'), split(22, bank, '-40/1')]),
  tx(30, '2026-11-20', [split(31, bank, '5/1'), split(32, sales, '-5/1')]),
]);

test('period totals match the ledger report and exclude postings outside the period', () => {
  const [usd] = taxPeriodSummary(sample(), december, [vat]);
  const ledger = ledgerReport(sample(), december).profit[0];
  expect(usd.currency).toBe(currency);
  expect(usd.income).toBe(ledger.income);
  expect(usd.expenses).toBe(ledger.expenses);
  expect(usd.net).toBe(ledger.net);
  expect(usd.income).toBe('100.00');
  expect(usd.taxCollected).toBe('10.00');
  expect(usd.categories.find(c => c.type === 'INCOME')?.credit).toBe(usd.income);
});

test('refuses a summary when the posted period does not balance', () => {
  const unbalanced = book([tx(40, '2026-12-05', [split(41, bank, '50/1'), split(42, sales, '-49/1')])]);
  expect(() => taxPeriodSummary(unbalanced, december, [vat])).toThrow(/do not match the ledger/);
});
