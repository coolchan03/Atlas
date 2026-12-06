import { saleJournal } from '../../../src/accounting/bookInvestmentSale';

const base = { date: '2026-03-02', currency: 'CURRENCY:USD', security: 'FUND:ABC', bankAccountId: 'bank', costAccountId: 'cost', gainAccountId: 'gain' };
const sum = (splits: { amount: string }[]) => splits.reduce((t, s) => t + Math.round(Number(s.amount) * 100), 0);

test('a gain posts proceeds to the bank, basis out of cost, and the gain to income, balancing to zero', () => {
  const j = saleJournal({ ...base, proceeds: '1500.00', basis: '1000.00' });
  expect(j.splits).toEqual([
    { accountId: 'bank', amount: '1500.00', memo: 'Proceeds FUND:ABC' },
    { accountId: 'cost', amount: '-1000.00', memo: 'Cost FUND:ABC' },
    { accountId: 'gain', amount: '-500.00', memo: 'Realized gain FUND:ABC' },
  ]);
  expect(sum(j.splits)).toBe(0);
});

test('a loss debits the gain account, and the entry still balances', () => {
  const j = saleJournal({ ...base, proceeds: '800', basis: '1000' });
  expect(j.splits.find(s => s.accountId === 'gain')?.amount).toBe('200.00');
  expect(sum(j.splits)).toBe(0);
});

test('a sale at exactly its cost has no gain line', () => {
  const j = saleJournal({ ...base, proceeds: '250.00', basis: '250.00' });
  expect(j.splits.map(s => s.accountId)).toEqual(['bank', 'cost']);
});

test('a basis that does not land on whole cents is refused, not rounded', () => {
  expect(() => saleJournal({ ...base, proceeds: '100', basis: '0.335' })).toThrow('whole cents');
});

test('the three accounts must be different', () => {
  expect(() => saleJournal({ ...base, gainAccountId: 'bank', proceeds: '10', basis: '5' })).toThrow('must be different');
});
