import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { BusinessInvestmentsPanel } from '../../../src/accounting/BusinessInvestmentsPanel';
import type { BusinessData } from '../../../src/accounting/businessData';

const data: BusinessData = {
  version: 1, taxTables: [], budgets: [], prices: {}, rates: [],
  lots: {
    'FUND:ABC': [
      { id: 'ABC-old', acquired: '2025-01-10', units: '10', cost: '1000.00' },
      { id: 'ABC-new', acquired: '2025-06-02', units: '5', cost: '600.00' },
      { id: 'ABC-closed', acquired: '2024-03-01', units: '0', cost: '0.00' },
    ],
  },
} as BusinessData;

test('the sale offers each open lot to pick, skips closed ones, and the caption shows the chosen order', () => {
  const { getByTestId, queryByTestId, getByText } = render(<BusinessInvestmentsPanel companyId="c1" data={data} disabled={false} />);
  expect(getByText('No lots chosen: the earliest lots are sold first.')).toBeTruthy();
  expect(getByTestId('lot-pick-ABC-old')).toBeTruthy();
  expect(getByTestId('lot-pick-ABC-new')).toBeTruthy();
  expect(queryByTestId('lot-pick-ABC-closed')).toBeNull();

  fireEvent.press(getByTestId('lot-pick-ABC-new'));
  expect(getByText('Selling 1 chosen lot(s), in the order picked.')).toBeTruthy();
});
