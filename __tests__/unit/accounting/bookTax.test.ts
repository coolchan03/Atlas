import { taxedLine, rateOn, validateTaxTable, type TaxTable } from '../../../src/accounting/bookTax';

const tax = '3'.repeat(32);
const table: TaxTable = {
  id: '1'.repeat(32), name: 'Sales', taxAccountId: tax,
  rates: [
    { effectiveFrom: '2025-01-01', percent: '10', mode: 'exclusive' },
    { effectiveFrom: '2026-07-01', percent: '7.5', mode: 'inclusive' },
  ],
};

test('a dated rate applies only from its effective date', () => {
  expect(rateOn(table, '2025-12-31').percent).toBe('10');
  expect(rateOn(table, '2026-07-01').percent).toBe('7.5');
  expect(() => rateOn(table, '2024-06-01')).toThrow('No rate in Sales applies');
});

test('exclusive tax is added to the net amount exactly', () => {
  expect(taxedLine(table, '2025-03-01', { description: 'Sale', accountId: '2'.repeat(32), amount: '100.00' })).toMatchObject({ amount: '100.00', taxAmount: '10.00' });
});

test('inclusive tax is taken out of the gross amount exactly', () => {
  // 107.50 gross at 7.5% inclusive: tax = 107.50 * 7.5 / 107.5 = 7.50, net = 100.00
  expect(taxedLine(table, '2026-08-01', { description: 'Sale', accountId: '2'.repeat(32), amount: '107.50' })).toMatchObject({ amount: '100.00', taxAmount: '7.50' });
});

test('refuses inclusive amounts that do not split into whole cents', () => {
  expect(() => taxedLine(table, '2026-08-01', { description: 'Sale', accountId: '2'.repeat(32), amount: '100.00' })).toThrow('whole cents');
});

test('refuses a malformed table: unsorted dates, bad percentage, missing name', () => {
  expect(() => validateTaxTable({ ...table, rates: [table.rates[1], table.rates[0]] })).toThrow('increasing effective dates');
  expect(() => validateTaxTable({ ...table, rates: [{ effectiveFrom: '2025-01-01', percent: '150', mode: 'exclusive' }] })).toThrow('0 to 100');
  expect(() => validateTaxTable({ ...table, name: '  ' })).toThrow('Name the tax table');
});
