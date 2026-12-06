import { disposeUnits, marketValue, openLot, portfolioValue, priceOn, type Lot } from '../../../src/accounting/bookLots';

const lots = (): Lot[] => openLot(openLot([], { id: 'A', acquired: '2026-01-05', units: '10', cost: '1000.00' }),
  { id: 'B', acquired: '2026-02-05', units: '5', cost: '400.00' });

test('FIFO sale closes the oldest lot first and apportions proceeds by units', () => {
  const result = disposeUnits(lots(), { date: '2026-06-01', units: '12', proceeds: '1500.00' });
  expect(result.realized).toEqual([
    { lotId: 'A', units: '10.00', basis: '1000.00', proceeds: '1250.00', gain: '250.00' },
    { lotId: 'B', units: '2.00', basis: '160.00', proceeds: '250.00', gain: '90.00' },
  ]);
  expect(result.gain).toBe('340.00');
  expect(result.lots.find(l => l.id === 'B')).toMatchObject({ units: '3.00', cost: '240.00' });
});

test('a named lot is closed before any other, regardless of date', () => {
  const result = disposeUnits(lots(), { date: '2026-06-01', units: '3', proceeds: '300.00', lotIds: ['B'] });
  expect(result.realized.map(r => r.lotId)).toEqual(['B']);
  expect(result.gain).toBe('60.00');
});

test('a sale larger than the held units is refused, not clipped', () => {
  expect(() => disposeUnits(lots(), { date: '2026-06-01', units: '16', proceeds: '1.00' })).toThrow('larger than the units held');
});

test('a non-terminating slice is shown as an exact fraction', () => {
  const result = disposeUnits(lots(), { date: '2026-06-01', units: '3', proceeds: '100.00' });
  expect(result.realized[0].proceeds).toBe('100.00');
  const third = disposeUnits(lots(), { date: '2026-06-01', units: '1', proceeds: '10.00' });
  expect(third.gain).toBe('-90.00');
});

test('prices are looked up as of a date and missing history is refused', () => {
  const history = [{ date: '2026-01-10', price: '105.5' }, { date: '2026-03-01', price: '98.25' }];
  expect(priceOn(history, '2026-02-01')).toBe('105.5');
  expect(priceOn(history, '2026-03-01')).toBe('98.25');
  expect(() => priceOn(history, '2025-12-31')).toThrow('No price is recorded');
});

test('market value is exact', () => {
  expect(marketValue({ id: 'A', acquired: '2026-01-05', units: '3', cost: '0' }, '98.25')).toBe('294.75');
});

test('portfolio valuation uses the latest price on or before the date and refuses a missing quote', () => {
  const holdings = { 'FUND:ABC': lots() };
  const prices = { 'FUND:ABC': [{ date: '2026-03-01', price: '120' }] };
  expect(portfolioValue(holdings, prices, '2026-04-01')).toEqual([
    { security: 'FUND:ABC', units: '15.00', cost: '1400.00', price: '120', marketValue: '1800.00', unrealized: '400.00' },
  ]);
  expect(() => portfolioValue(holdings, { 'FUND:ABC': [] }, '2026-04-01')).toThrow('No price is recorded');
});
