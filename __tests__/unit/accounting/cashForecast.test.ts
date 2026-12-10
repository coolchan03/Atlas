import {forecastRange} from '../../../src/accounting/cashForecast';

describe('cash-flow forecast', () => {
  it('shows a low-high range, not one number, from open invoices and recurring bills', () => {
    const points = forecastRange({
      asOf: '2026-12-01',
      openingCash: 100000,
      weeks: 4,
      receivables: [{id: 'INV-7', dueDate: '2026-12-10', amount: 50000}],
      bills: [],
      recurring: [{id: 'rent', dayOfMonth: 5, amount: 30000}],
      lateDays: 20,
      costSpread: 0.1,
    });

    expect(points).toHaveLength(4);
    for (const p of points) expect(p.low).toBeLessThanOrEqual(p.high);
    const last = points[3];
    expect(last.low).toBeLessThan(last.high);
    expect(last.high).toBe(100000 + 50000 - 30000);
    expect(last.low).toBe(100000 + 0 - 33000);
  });
});
