import { decodeBook } from '../../../src/accounting/book';
import { createJournalDraft, decimalJournalAmount, journalAccounts, previewBookChanges, type JournalInput } from '../../../src/accounting/bookJournalPlan';
import { verifyEditedBook } from '../../../src/accounting/bookEditPlan';

const gid= (n: number) => n.toString(16).padStart(32, '0');
const root = gid(1), bank = gid(2), water = gid(3), rent = gid(4), eur = gid(5), receivable = gid(6), tx = gid(10);
const currency = 'CURRENCY:USD';
const account = (id: string, name: string, type: string, commodity = currency) => ({ id, name, type, commodity, parentId: root });
function fixture(format = 'xml') {
  return decodeBook(JSON.stringify({ format, rootId: root, templateRootId: '', accounts: [
    { id: root, name: 'Root', type: 'ROOT', commodity: '', parentId: '' }, account(bank, 'Checking', 'BANK'), account(water, 'Water', 'EXPENSE'), account(rent, 'Rent', 'EXPENSE'), account(eur, 'Euro bank', 'BANK', 'CURRENCY:EUR'), account(receivable, 'A/R', 'RECEIVABLE'),
  ], transactions: [{ id: tx, date: '2026-12-01', description: 'Original', currency, splits: [
    { id: gid(11), accountId: water, value: '50/1', quantity: '50/1', memo: '', reconciled: 'n' },
    { id: gid(12), accountId: bank, value: '-50/1', quantity: '-50/1', memo: 'Original', reconciled: 'y' },
  ] }] }));
}
const input: JournalInput = { date: '2026-12-02', description: 'December adjustment', currency, splits: [
  { accountId: water, amount: '125.50', memo: 'Water' }, { accountId: rent, amount: '24.50', memo: 'Rent' }, { accountId: bank, amount: '-150', memo: 'Payment' },
] };
const draft = () => createJournalDraft(input, [gid(100), gid(101), gid(102), gid(103)]);

test('parses exact decimals, including int64 amounts and negative credits, without floats', () => {
  expect(decimalJournalAmount('125.50')).toBe('12550/100');
  expect(decimalJournalAmount('-125.50')).toBe('-12550/100');
  expect(decimalJournalAmount('92233720368547758.07')).toBe('9223372036854775807/100');
  expect(decimalJournalAmount('-9223372036854775808')).toBe('-9223372036854775808/1');
  expect(decimalJournalAmount('+0.000000001')).toBe('1/1000000000');
});
test('rejects invalid, zero, scientific, overprecision and overflowing amounts', () => {
  for (const value of ['0', '-0.00', '1,234', '$12', '1e3', '1.0000000001', '9223372036854775808', '-9223372036854775809', '1/2', 'NaN']) expect(() => decimalJournalAmount(value)).toThrow();
});
test('creates a balanced new multi-split entry without mutating any old records', () => {
  for (const format of ['xml', 'gzip-xml', 'sqlite']) {
    const book = fixture(format), entry = draft();
    const after = previewBookChanges(book, { edits: [], journals: [entry] });
    expect(book.transactions.length).toBe(1);
    expect(after.transactions.length).toBe(2);
    expect(after.transactions[0]).toEqual(book.transactions[0]);
    expect(after.accounts).toEqual(book.accounts);
    expect(after.transactions[1]).toEqual({ id: entry.id, date: entry.date, currency, description: entry.description, splits: entry.splits.map(s => ({ id: s.id, accountId: s.accountId, value: s.amount, quantity: s.amount, memo: s.memo, reconciled: 'n' })) });
  }
});
test('combines new journals with reviewed field edits and verifies the resulting ledger', () => {
  const book = fixture();
  const after = previewBookChanges(book, { edits: [{ kind: 'description', transactionId: tx, splitId: '', before: 'Original', after: 'Reviewed' }], journals: [draft()] });
  expect(after.transactions[0].description).toBe('Reviewed');
  verifyEditedBook(after, { ...after, transactions: [...after.transactions].reverse() });
  expect(() => verifyEditedBook(after, book)).toThrow();
});
test('rejects unbalanced entries, malformed dates, duplicate IDs and existing identifiers', () => {
  const book = fixture(), e = draft();
  for (const entry of [ { ...e, date: '2026-02-29' }, { ...e, date: '2026-12-02T00:00' }, { ...e, id: tx }, { ...e, splits: [...e.splits.slice(0, 2), { ...e.splits[2], amount: '-149/1' }] }, { ...e, splits: [...e.splits.slice(0, 2), { ...e.splits[2], id: gid(11) }] } ]) {
    expect(() => previewBookChanges(book, { edits: [], journals: [entry] })).toThrow();
  }
  expect(() => previewBookChanges(book, { edits: [], journals: [e, e] })).toThrow();
  expect(() => createJournalDraft(input, [gid(100), gid(100), gid(102), gid(103)])).toThrow();
});
test('blocks root, missing, cross-currency, receivable and single-account journals', () => {
  const book = fixture(), e = draft();
  expect(journalAccounts(book, currency).map(a => a.id)).toEqual([bank, water, rent]);
  for (const accountId of [root, eur, receivable, gid(999)]) expect(() => previewBookChanges(book, { edits: [], journals: [{ ...e, splits: [...e.splits.slice(0, 2), { ...e.splits[2], accountId }] }] })).toThrow();
  expect(() => previewBookChanges(book, { edits: [], journals: [{ ...e, splits: e.splits.map(s => ({ ...s, accountId: water })) }] })).toThrow();
});
test('rejects empty changes, invalid numeric payloads and forbidden text at the shared review gate', () => {
  const book = fixture(), e = draft();
  expect(() => previewBookChanges(book, { edits: [], journals: [] })).toThrow();
  expect(() => previewBookChanges(book, { edits: [], journals: [{ ...e, description: 'bad\u0000' }] })).toThrow();
  for (const amount of ['0/1', '01/1', '1/-1', '1/0', '9223372036854775808/1', '1/10000000000']) expect(() => previewBookChanges(book, { edits: [], journals: [{ ...e, splits: [...e.splits.slice(0, 2), { ...e.splits[2], amount }] }] })).toThrow();
});
