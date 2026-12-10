import { emptyBusinessData, parseBusinessData, serializeBusinessData } from '../../../src/accounting/businessData';

test('a missing record reads as empty planning data', () => {
  expect(parseBusinessData(null)).toEqual(emptyBusinessData());
});

test('a round trip keeps every value exactly', () => {
  const data = { ...emptyBusinessData(), lots: { 'FUND:ABC': [{ id: 'L1', acquired: '2026-01-05', units: '3.5', cost: '700.25' }] }, prices: { 'FUND:ABC': [{ date: '2026-02-01', price: '210.125' }] } };
  expect(parseBusinessData(serializeBusinessData(data))).toEqual(data);
});

test('an invalid record is refused before it is stored or shown', () => {
  const bad = { ...emptyBusinessData(), rates: [{ from: 'CURRENCY:EUR', to: 'CURRENCY:EUR', rate: '1', date: '2026-01-01' }] };
  expect(() => serializeBusinessData(bad)).toThrow('two different currencies');
  expect(() => parseBusinessData(JSON.stringify({ ...emptyBusinessData(), version: 2 }))).toThrow('unknown version');
});
