import { decodeBook, type LedgerBook } from '../../../src/accounting/book';
import { agingReport, documentJournal, outstandingByRef, paymentJournal, taxFromPercent, type DocumentInput } from '../../../src/accounting/bookReceivables';
import { decimalJournalAmount, type JournalInput } from '../../../src/accounting/bookJournalPlan';
import { add, rational, zero } from '../../../src/accounting/rational';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), bank = id(2), ar = id(3), ap = id(4), income = id(5), expense = id(6), taxOut = id(7), taxIn = id(8);
const currency = 'CURRENCY:USD';
const accounts = [
  { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
  { id: bank, name: 'Checking', type: 'BANK', parentId: root, commodity: currency },
  { id: ar, name: 'Receivable', type: 'RECEIVABLE', parentId: root, commodity: currency },
  { id: ap, name: 'Payable', type: 'PAYABLE', parentId: root, commodity: currency },
  { id: income, name: 'Sales', type: 'INCOME', parentId: root, commodity: currency },
  { id: expense, name: 'Supplies', type: 'EXPENSE', parentId: root, commodity: currency },
  { id: taxOut, name: 'Sales tax', type: 'LIABILITY', parentId: root, commodity: currency },
  { id: taxIn, name: 'Input tax', type: 'ASSET', parentId: root, commodity: currency },
];

/** Raw transaction records, as the native reader would produce them. Each posted journal must balance exactly. */
type RawTx = { id: string; date: string; description: string; currency: string; splits: unknown[] };
function toRaw(journal: JournalInput, n: number): RawTx {
  const splits = journal.splits.map((s, i) => {
    const value = rational(decimalJournalAmount(s.amount));
    return { id: id(n * 100 + i + 1), accountId: s.accountId, value: `${value.n}/${value.d}`, quantity: `${value.n}/${value.d}`, memo: s.memo, reconciled: 'n' };
  });
  const total = splits.reduce((sum, s) => add(sum, rational(s.value)), zero());
  expect(total).toEqual(zero());
  return { id: id(n), date: journal.date, description: journal.description, currency, splits };
}
const build = (txs: RawTx[]): LedgerBook => decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts, transactions: txs }));
const post = (txs: RawTx[], journal: JournalInput, n: number): RawTx[] => [...txs, toRaw(journal, n)];

const invoice = (overrides: Partial<DocumentInput> = {}): DocumentInput => ({
  ref: 'INV-1001', date: '2026-01-01', currency, controlAccountId: ar, party: 'Acme',
  lines: [{ description: 'Consulting', accountId: income, amount: '100.00', taxAccountId: taxOut, taxAmount: '8.00' }],
  ...overrides,
});

test('an invoice posts a balanced receivable with income and tax credits', () => {
  const journal = documentJournal('receivable', invoice());
  const debit = journal.splits.find(s => s.accountId === ar);
  expect(debit).toMatchObject({ amount: '108.00', memo: 'INV:INV-1001' });
  expect(journal.splits.find(s => s.accountId === income)?.amount).toBe('-100.00');
  expect(journal.splits.find(s => s.accountId === taxOut)?.amount).toBe('-8.00');
  expect(journal.description).toBe('Invoice INV-1001 Acme');
});

test('a tax on an odd amount is computed exactly or refused, never rounded', () => {
  expect(taxFromPercent('10.00', '7.5')).toBe('0.75');
  expect(() => taxFromPercent('10.01', '7.5')).toThrow('whole minor unit');
});

test('partial payments reduce the outstanding balance exactly and over-allocation is refused', () => {
  let txs = post([], documentJournal('receivable', invoice()), 1);
  let book = build(txs);
  expect(outstandingByRef(book, 'receivable', ar).get('INV-1001')).toEqual(rational('108/1'));
  txs = post(txs, paymentJournal('receivable', book, {
    ref: 'R-1', date: '2026-01-10', currency, controlAccountId: ar, bankAccountId: bank, party: 'Acme',
    allocations: [{ ref: 'INV-1001', amount: '50.25' }],
  }), 2);
  book = build(txs);
  expect(outstandingByRef(book, 'receivable', ar).get('INV-1001')).toEqual(rational('231/4'));
  expect(() => paymentJournal('receivable', book, {
    ref: 'R-2', date: '2026-01-11', currency, controlAccountId: ar, bankAccountId: bank, party: 'Acme',
    allocations: [{ ref: 'INV-1001', amount: '60.00' }],
  })).toThrow('less outstanding');
});

test('a credit note reduces the invoice it names and nets it off', () => {
  let txs = post([], documentJournal('receivable', invoice()), 1);
  txs = post(txs, documentJournal('receivable', invoice({ ref: 'CN-1', appliesTo: 'INV-1001', lines: [{ description: 'Refund', accountId: income, amount: '20.00' }] }), true), 2);
  expect(outstandingByRef(build(txs), 'receivable', ar).get('INV-1001')).toEqual(rational('88/1'));
});

test('a credit note must name the document it reduces', () => {
  expect(() => documentJournal('receivable', invoice({ ref: 'CN-2' }), true)).toThrow('must name the document');
});

test('a bill mirrors the invoice on the payable side and pays down the vendor balance', () => {
  const bill = invoice({ ref: 'B-77', controlAccountId: ap, party: 'Supplier', lines: [{ description: 'Paper', accountId: expense, amount: '40.00' }] });
  let txs = post([], documentJournal('payable', bill), 1);
  let book = build(txs);
  expect(outstandingByRef(book, 'payable', ap).get('B-77')).toEqual(rational('40/1'));
  txs = post(txs, paymentJournal('payable', book, {
    ref: 'P-1', date: '2026-01-05', currency, controlAccountId: ap, bankAccountId: bank, party: 'Supplier',
    allocations: [{ ref: 'B-77', amount: '40.00' }],
  }), 2);
  expect(outstandingByRef(build(txs), 'payable', ap).has('B-77')).toBe(false);
});

test('aging places overdue invoices in the right bucket by days past due', () => {
  const book = build(post([], documentJournal('receivable', invoice({ date: '2026-01-01' })), 1));
  const [row] = agingReport(book, 'receivable', { controlAccountId: ar, asOf: '2026-03-01', termsDays: { 'INV-1001': 30 } });
  expect(row).toEqual({ ref: 'INV-1001', outstanding: '108.00', daysOverdue: 29, bucket: '1-30' });
  const [later] = agingReport(book, 'receivable', { controlAccountId: ar, asOf: '2026-04-15', termsDays: { 'INV-1001': 30 } });
  expect(later).toMatchObject({ daysOverdue: 74, bucket: '61-90' });
});

test('refuses a document whose control account is also a line account, and a zero total', () => {
  expect(() => documentJournal('receivable', invoice({ lines: [{ description: 'x', accountId: ar, amount: '5.00' }] }))).toThrow('control account');
  expect(() => documentJournal('receivable', invoice({ lines: [{ description: 'x', accountId: income, amount: '0.00' }] }))).toThrow('nonzero amount');
});
