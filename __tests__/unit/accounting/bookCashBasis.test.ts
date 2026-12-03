import { decodeBook } from '../../../src/accounting/book';
import { cashBasisIncome } from '../../../src/accounting/bookCashBasis';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), ar = id(3), bank = id(2), sales = id(5), services = id(9);
const cur = 'CURRENCY:USD';
const account = (guid: string, name: string, type: string) => ({ id: guid, name, type, parentId: root, commodity: cur });
const split = (n: number, accountId: string, value: string, memo = '') => ({ id: id(n), accountId, value, quantity: value, memo, reconciled: 'n' });
const book = (transactions: unknown[]) => decodeBook(JSON.stringify({
  format: 'xml', rootId: root, templateRootId: '',
  accounts: [{ id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' }, account(bank, 'Checking', 'BANK'), account(ar, 'Receivable', 'RECEIVABLE'), account(sales, 'Sales', 'INCOME'), account(services, 'Services', 'INCOME')],
  transactions,
}));

// Invoice INV-1: 100 of sales and 50 of services, gross 150 (no tax). Invoice dated in January.
const invoice = {
  id: id(20), date: '2026-01-05', description: 'Invoice', currency: cur,
  splits: [split(21, ar, '150/1', 'INV:INV-1'), split(22, sales, '-100/1'), split(23, services, '-50/1')],
};
// Credit note of 30 reducing INV-1's services income, dated in February.
const credit = {
  id: id(30), date: '2026-02-03', description: 'Credit', currency: cur,
  splits: [split(31, ar, '-30/1', 'CN:INV-1'), split(32, services, '30/1')],
};
// Payment of 60 against INV-1, received in March.
const payment = {
  id: id(40), date: '2026-03-10', description: 'Receipt', currency: cur,
  splits: [split(41, bank, '60/1'), split(42, ar, '-60/1', 'PMT:INV-1')],
};

test('accrual income follows invoice and credit-note dates; cash follows payment dates', () => {
  const ledger = book([invoice, credit, payment]);
  const jan = cashBasisIncome(ledger, { controlAccountId: ar, from: '2026-01-01', through: '2026-01-31' });
  expect(jan).toEqual([
    { accountId: sales, name: 'Sales', accrual: '100.00', cash: '0.00', difference: '100.00' },
    { accountId: services, name: 'Services', accrual: '50.00', cash: '0.00', difference: '50.00' },
  ]);
  const mar = cashBasisIncome(ledger, { controlAccountId: ar, from: '2026-03-01', through: '2026-03-31' });
  // 60 paid of a 120 gross (150 invoice less 30 credit): 40% of each account's billed income, i.e. 100 * 60/120.
  expect(mar.find(r => r.name === 'Sales')).toMatchObject({ accrual: '0.00', cash: '50.00', difference: '-50.00' });
});

test('a partial payment recognizes its exact share, never rounded', () => {
  const ledger = book([invoice, { ...payment, splits: [split(41, bank, '1/1'), split(42, ar, '-1/1', 'PMT:INV-1')] }]);
  const row = cashBasisIncome(ledger, { controlAccountId: ar, from: '2026-03-01', through: '2026-03-31' }).find(r => r.name === 'Sales');
  // 100 of sales income times 1/150 paid is 2/3, which is not a terminating decimal, so it is shown as a fraction.
  expect(row?.cash).toBe('2/3');
});

test('a refused period is reported, not guessed', () => {
  expect(() => cashBasisIncome(book([]), { controlAccountId: ar, from: '2026-02-01', through: '2026-01-01' })).toThrow('valid reporting period');
});
