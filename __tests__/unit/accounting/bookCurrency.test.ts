import { convertAmount, convertTotals } from '../../../src/accounting/bookCurrency';

const USD = 'CURRENCY:USD', EUR = 'CURRENCY:EUR';

test('totals are converted with the latest rate on or before the date, exactly', () => {
  const rates = [
    { from: EUR, to: USD, rate: '1.05', date: '2026-01-01' },
    { from: EUR, to: USD, rate: '1.10', date: '2026-06-01' },
  ];
  expect(convertTotals({ [USD]: '100.00', [EUR]: '50.00' }, { target: USD, rates, asOf: '2026-07-01' })).toBe('155.00');
  expect(convertTotals({ [USD]: '100.00', [EUR]: '50.00' }, { target: USD, rates, asOf: '2026-03-01' })).toBe('152.50');
});

test('a currency with no rate on or before the date is refused, never assumed to be 1', () => {
  expect(() => convertTotals({ [EUR]: '50.00' }, { target: USD, rates: [], asOf: '2026-07-01' })).toThrow('No EUR to USD rate');
});

test('conversion keeps every digit and shows a fraction when it does not terminate', () => {
  expect(convertAmount('10.00', '1/3')).toBe('10/3');
  expect(() => convertAmount('10.00', '0.00')).toThrow('must be positive');
});
