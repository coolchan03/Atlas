import { decodeBook, type LedgerBook } from '../../../src/accounting/book';
import { accountRegister, ledgerCsv, ledgerReport, period } from '../../../src/accounting/reports';
import { add, display, rational } from '../../../src/accounting/rational';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), bank = id(2), income = id(3), expense = id(4), equity = id(5);
const acct = (n: string, name: string, type: string, parentId = root) => ({ id: n, name, type, parentId, commodity: type === 'ROOT' ? '' : 'CURRENCY:USD' });
const split = (n: number, accountId: string, value: string, quantity = value) => ({ id: id(n), accountId, value, quantity, memo: '', reconciled: 'n' });
const transaction = (n: number, date: string, description: string, splits: ReturnType<typeof split>[], currency = 'CURRENCY:USD') => ({ id: id(n), date, description, splits, currency });
function fixture() {
  return { format: 'gzip-xml', rootId: root, templateRootId: '', accounts: [acct(root, 'Root', 'ROOT', ''), acct(bank, 'Checking', 'BANK'), acct(income, 'Sales', 'INCOME'), acct(expense, 'Utilities', 'EXPENSE'), acct(equity, 'Opening balance', 'EQUITY')], transactions: [
    transaction(10, '2025-12-31 10:00:00 -0600', 'Opening', [split(20, bank, '100000/100'), split(21, equity, '-1000/1')]),
    transaction(11, '20260102120000', 'Sales', [split(22, bank, '250000/100'), split(23, income, '-2500/1')]),
    transaction(12, '2026-01-03', 'Electricity', [split(24, bank, '-8612/100'), split(25, expense, '8612/100')]),
  ] };
}
const range = period('2026-01-01', '2026-12-31');
const decode = (r = fixture()): LedgerBook => decodeBook(JSON.stringify(r));

test('uses exact rational amounts including negative GnuCash denominators and int64 values', () => {
  expect(display(add(rational('1/3'), rational('2/3')))).toBe('1.00');
  expect(display(rational('5/-100'))).toBe('500.00');
  expect(display(rational('9223372036854775807/100'))).toBe('92233720368547758.07');
  expect(() => rational('1/0')).toThrow('denominator');
});
test('reports account balances and period profit without including opening equity as income', () => {
  const b = decode();
  expect(b.issues).toEqual([]);
  const report = ledgerReport(b, range);
  expect(report.transactions).toBe(2);
  expect(report.profit).toEqual([{ currency: 'CURRENCY:USD', income: '2500.00', expenses: '86.12', net: '2413.88' }]);
  expect(report.rows.find(r => r.accountId === bank)).toMatchObject({ opening: '1000.00', debit: '2500.00', credit: '86.12', ending: '3413.88' });
  expect(accountRegister(b, bank, range).map(r => r.running)).toEqual(['3500.00', '3413.88']);
});
test('preserves separate posting currencies and account quantities', () => {
  const b = fixture();
  b.accounts.push({ ...acct(id(6), 'Euro bank', 'BANK'), commodity: 'CURRENCY:EUR' });
  b.transactions.push(transaction(13, '2026-01-05', 'FX', [split(26, bank, '-120/1'), split(27, id(6), '120/1', '100/1')]));
  const book = decode(b);
  expect(book.issues).toEqual([]);
  expect(accountRegister(book, id(6), range)[0]).toMatchObject({ value: '120.00', currency: 'CURRENCY:USD', quantity: '100.00', commodity: 'CURRENCY:EUR', running: '100.00' });
});
test('does not treat malformed, duplicate, disconnected or template entries as valid posted data', () => {
  const b = fixture();
  b.transactions[0].splits[0].value = '100/1';
  expect(decode(b).issues.join(' ')).toContain('do not balance');
  const duplicate = fixture(); duplicate.transactions.push(duplicate.transactions[0]);
  expect(() => decode(duplicate)).toThrow('Repeated');
  const missing = fixture(); missing.transactions[0].splits[0].accountId = id(99);
  expect(() => decode(missing)).toThrow('invalid account');
  const template = fixture(); template.format = 'sqlite'; template.templateRootId = id(90);
  template.accounts.push(acct(id(90), 'Template Root', 'ROOT', ''), acct(id(91), 'Template', 'BANK', id(90)));
  template.transactions.push(transaction(14, '2026-01-06', 'Unposted template', [split(28, id(91), '0/1'), split(29, id(91), '0/1')]));
  expect(decode(template).ignoredTemplates).toBe(1);
  expect(decode(template).transactions).toHaveLength(3);
});
test('guards spreadsheet exports and rejects invalid periods', () => {
  expect(ledgerCsv([{ name: '=2+2', amount: '-20.00' }], ['name', 'amount'])).toContain('"\'=2+2","-20.00"');
  expect(() => period('2026-02-30', '2026-03-01')).toThrow();
});

test('keeps account hierarchy validation and split diagnostics after decoding', () => {
  const cyclic = fixture();
  cyclic.accounts[1].parentId = bank;
  expect(() => decode(cyclic)).toThrow('Invalid account hierarchy');
  const duplicate = fixture();
  duplicate.transactions[1].splits[0].id = duplicate.transactions[0].splits[0].id;
  expect(() => decode(duplicate)).toThrow('Repeated split');
  const mixed = fixture();
  mixed.templateRootId = id(90);
  mixed.accounts.push(acct(id(90), 'Template root', 'ROOT', ''), acct(id(91), 'Template', 'BANK', id(90)));
  mixed.transactions[0].splits[0].accountId = id(91);
  expect(() => decode(mixed)).toThrow('mixes template and posted accounts');
  const short = fixture();
  short.transactions[0].splits.pop();
  short.transactions[0].splits[0].quantity = '1/1';
  expect(decode(short).issues).toEqual([
    '1 transaction(s) do not balance exactly.',
    '1 transaction(s) have fewer than two splits.',
    '1 same-commodity splits have different values and quantities.',
  ]);
});
