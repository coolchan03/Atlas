import { decodeBook } from '../../../src/accounting/book';
import { createJournalDraft, previewBookChanges, type JournalInput } from '../../../src/accounting/bookJournalPlan';

const gid = (n: number) => n.toString(16).padStart(32, '0');
const root = gid(1), bank = gid(2), water = gid(3), currency = 'CURRENCY:USD';
const account = (id: string, name: string, type: string) => ({ id, name, type, commodity: currency, parentId: root });
const book = () => decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts: [
  { id: root, name: 'Root', type: 'ROOT', commodity: '', parentId: '' }, account(bank, 'Checking', 'BANK'), account(water, 'Water', 'EXPENSE'),
], transactions: [] }));
const entry = (amount: string) => {
  const input: JournalInput = { date: '2026-12-02', description: 'Water bill', currency, splits: [
    { accountId: water, amount: '10.00', memo: '' }, { accountId: bank, amount, memo: '' },
  ] };
  return createJournalDraft(input, [gid(100), gid(101), gid(102)]);
};

test('a balanced entry is accepted', () => {
  expect(previewBookChanges(book(), { edits: [], journals: [entry('-10.00')] }).transactions).toHaveLength(1);
});

test('an entry off by one cent is refused', () => {
  expect(() => previewBookChanges(book(), { edits: [], journals: [entry('-9.99')] })).toThrow(/balance exactly/);
});
