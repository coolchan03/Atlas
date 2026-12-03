import { decodeBook } from '../../../src/accounting/book';
import { budgetVersusActual, validateBudget, type Budget } from '../../../src/accounting/bookBudgets';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), bank = id(2), food = id(3), salary = id(4);
const currency = 'CURRENCY:USD';
const book = decodeBook(JSON.stringify({
  format: 'xml', rootId: root, templateRootId: '',
  accounts: [
    { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
    { id: bank, name: 'Checking', type: 'BANK', parentId: root, commodity: currency },
    { id: food, name: 'Food', type: 'EXPENSE', parentId: root, commodity: currency },
    { id: salary, name: 'Salary', type: 'INCOME', parentId: root, commodity: currency },
  ],
  transactions: [
    { id: id(10), date: '2026-01-05', description: 'Groceries', currency, splits: [
      { id: id(11), accountId: food, value: '30000/100', quantity: '30000/100', memo: '', reconciled: 'n' },
      { id: id(12), accountId: bank, value: '-30000/100', quantity: '-30000/100', memo: '', reconciled: 'n' }] },
    { id: id(20), date: '2026-02-02', description: 'Pay', currency, splits: [
      { id: id(21), accountId: bank, value: '150000/100', quantity: '150000/100', memo: '', reconciled: 'n' },
      { id: id(22), accountId: salary, value: '-150000/100', quantity: '-150000/100', memo: '', reconciled: 'n' }] },
  ],
}));

const budget: Budget = {
  id: id(90), name: 'Household', currency, periodStarts: ['2026-01-01', '2026-02-01'],
  lines: [{ accountId: food, amounts: ['250.00', '250.00'] }, { accountId: salary, amounts: ['1500.00', '1500.00'] }],
};

test('expense rows compare debits with plan exactly and flag overspending', () => {
  const rows = budgetVersusActual(book, budget).filter(r => r.accountId === food);
  expect(rows[0]).toMatchObject({ period: 0, budget: '250.00', actual: '300.00', variance: '50.00', overBudget: true });
  expect(rows[1]).toMatchObject({ period: 1, actual: '0.00', variance: '-250.00', overBudget: false });
});

test('income rows flip the sign so a shortfall against plan is flagged', () => {
  const rows = budgetVersusActual(book, budget).filter(r => r.accountId === salary);
  expect(rows[1]).toMatchObject({ period: 1, budget: '1500.00', actual: '1500.00', variance: '0.00', overBudget: false });
  const short = budgetVersusActual(book, { ...budget, lines: [{ accountId: salary, amounts: ['1500.00', '2000.00'] }] });
  expect(short[1]).toMatchObject({ variance: '-500.00', overBudget: true });
});

test('refuses malformed budgets before comparing anything', () => {
  expect(() => validateBudget({ ...budget, periodStarts: ['2026-02-01', '2026-01-01'] })).toThrow('Period starts must increase');
  expect(() => validateBudget({ ...budget, lines: [{ accountId: food, amounts: ['250.00'] }] })).toThrow('one amount per period');
  expect(() => validateBudget({ ...budget, lines: [{ accountId: food, amounts: ['1,250.00', '1'] }] })).toThrow('decimal budget amount');
  expect(() => budgetVersusActual(book, { ...budget, lines: [{ accountId: id(99), amounts: ['1.00', '1.00'] }] })).toThrow('not in the book');
});
