import { decodeBook } from '../../../src/accounting/book';
import { applyBookEdits, eligibleMoveAccounts, verifyEditedBook, type BookEdit } from '../../../src/accounting/bookEditPlan';
const gid= (n: number) => n.toString(16).padStart(32, '0');
const root = gid(1), bank = gid(2), old = gid(3), target = gid(4), euro = gid(5), tx = gid(10), debit = gid(11), credit = gid(12);
const currency = 'CURRENCY:USD';
const acc = (id: string, type: string, commodity = currency) => ({ id, name: type, type, parentId: root, commodity });
function fixture() {
  return decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts: [
    { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' }, acc(bank, 'BANK'), acc(old, 'EXPENSE'), acc(target, 'EXPENSE'), acc(euro, 'EXPENSE', 'CURRENCY:EUR'),
  ], transactions: [{ id: tx, date: '2026-12-02', description: 'Old', currency, splits: [
    { id: debit, accountId: old, value: '1250/100', quantity: '25/2', memo: '', reconciled: 'n' },
    { id: credit, accountId: bank, value: '-25/2', quantity: '-1250/100', memo: 'Bank', reconciled: 'y' },
  ] }] }));
}
const edit = (kind: BookEdit['kind'], splitId: string, before: string, after: string): BookEdit => ({ kind, transactionId: tx, splitId, before, after });
const edits = [edit('description', '', 'Old', 'Water & utilities'), edit('memo', debit, '', 'City bill'), edit('account', debit, old, target)];

test('reviewed edits preserve the source and all amounts', () => {
  const original = fixture();
  const actual = applyBookEdits(original, edits);
  expect(original.transactions[0].description).toBe('Old');
  expect(original.transactions[0].splits[0].accountId).toBe(old);
  expect(actual.transactions[0].description).toBe('Water & utilities');
  expect(actual.transactions[0].splits[0]).toEqual({ ...original.transactions[0].splits[0], accountId: target, memo: 'City bill' });
  expect(actual.transactions[0].splits[1]).toEqual(original.transactions[0].splits[1]);
});
test('rejects reconciled, cross-currency and root account moves', () => {
  const book = fixture();
  expect(eligibleMoveAccounts(book, book.transactions[0], book.transactions[0].splits[1])).toEqual([]);
  expect(() => applyBookEdits(book, [edit('account', credit, bank, target)])).toThrow();
  expect(() => applyBookEdits(book, [edit('account', debit, old, euro)])).toThrow();
  expect(() => applyBookEdits(book, [edit('account', debit, old, root)])).toThrow();
});
test('rejects stale, duplicate and no-op corrections', () => {
  const book = fixture();
  expect(() => applyBookEdits(book, [edit('description', '', 'wrong', 'New')])).toThrow();
  expect(() => applyBookEdits(book, [edits[0], edits[0]])).toThrow();
  expect(() => applyBookEdits(book, [edit('description', '', 'Old', 'Old')])).toThrow();
});
test('rejects unbalanced or inconsistent amounts and forbidden control characters', () => {
  const book = fixture();
  book.transactions[0].splits[0].value = '1251/100';
  expect(() => applyBookEdits(book, edits)).toThrow();
  const mismatched = fixture();
  mismatched.transactions[0].splits[0].quantity = '1249/100';
  expect(() => applyBookEdits(mismatched, edits)).toThrow();
  expect(() => applyBookEdits(fixture(), [edit('description', '', 'Old', 'bad\u0000')])).toThrow();
});
test('verifies reordered results but refuses any unrelated ledger changes', () => {
  const expected = applyBookEdits(fixture(), edits);
  verifyEditedBook(expected, { ...expected, accounts: [...expected.accounts].reverse(), transactions: expected.transactions.map(t => ({ ...t, splits: [...t.splits].reverse() })) });
  const altered = JSON.parse(JSON.stringify(expected));
  altered.transactions[0].splits[1].memo = 'Unexpected change';
  expect(() => verifyEditedBook(expected, altered)).toThrow();
});
