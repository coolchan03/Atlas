import React from 'react';
import { render } from '@testing-library/react-native';
import { CashRangeCard } from '../../src/accounting/CashRangeCard';

it('shows the low-to-high cash range at each week end', () => {
  const view = render(
    <CashRangeCard
      input={{
        asOf: '2026-01-01',
        openingCash: 100000,
        weeks: 2,
        receivables: [{ id: 'r1', dueDate: '2026-01-03', amount: 50000 }],
        bills: [{ id: 'b1', dueDate: '2026-01-05', amount: 20000 }],
        recurring: [],
        lateDays: 7,
        costSpread: 0.1,
      }}
    />,
  );
  expect(view.getByText('Cash range')).toBeTruthy();
  // Week one ends 2026-01-07. High: the receivable is in and the bill is paid at its stated amount.
  // Low: the receivable is not in yet (7 days late) and the bill runs 10 percent over.
  expect(view.getByTestId('cash-week-2026-01-07')).toBeTruthy();
  expect(view.getByText('780.00 to 1300.00')).toBeTruthy();
});
