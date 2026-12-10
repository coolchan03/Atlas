import React from 'react';
import { render } from '@testing-library/react-native';
import { BankReconcileView } from '../../src/accounting/BankReconcileView';

it('shows matched count, the difference, and the lines left unmatched on each side', () => {
  const view = render(
    <BankReconcileView
      bank={[
        { id: 'b1', date: '2026-01-05', amount: -1250, description: 'ACME HARDWARE' },
        { id: 'b2', date: '2026-01-07', amount: -300, description: 'CORNER CAFE' },
      ]}
      ledger={[
        { id: 'l1', date: '2026-01-05', amount: -1250 },
        { id: 'l2', date: '2026-01-09', amount: -800 },
      ]}
    />,
  );
  expect(view.getByTestId('reconcile-matched').props.children).toBe('1 matched');
  expect(view.getByTestId('reconcile-difference').props.children).toBe('Difference 5.00');
  expect(view.getByTestId('reconcile-bank-b2')).toBeTruthy();
  expect(view.getByTestId('reconcile-ledger-l2')).toBeTruthy();
  expect(view.queryByTestId('reconcile-bank-b1')).toBeNull();
});
