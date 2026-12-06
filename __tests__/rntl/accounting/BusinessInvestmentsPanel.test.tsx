import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BusinessInvestmentsPanel } from '../../../src/accounting/BusinessInvestmentsPanel';
import { decodeBook } from '../../../src/accounting/book';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1);
const book = decodeBook(JSON.stringify({ format: 'xml', rootId: root, templateRootId: '', accounts: [{ id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' }], transactions: [] }));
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
  const { getByTestId, queryByTestId, getByText } = render(<BusinessInvestmentsPanel companyId="c1" book={book} data={data} disabled={false} onQueue={jest.fn().mockResolvedValue(true)} />);
  expect(getByText('No lots chosen: the earliest lots are sold first.')).toBeTruthy();
  expect(getByTestId('lot-pick-ABC-old')).toBeTruthy();
  expect(getByTestId('lot-pick-ABC-new')).toBeTruthy();
  expect(queryByTestId('lot-pick-ABC-closed')).toBeNull();

  fireEvent.press(getByTestId('lot-pick-ABC-new'));
  expect(getByText('Selling 1 chosen lot(s), in the order picked.')).toBeTruthy();
});

const usd = 'CURRENCY:USD';
const acct = (guid: string, name: string, type: string) => ({ id: guid, name, type, parentId: root, commodity: usd });
const bank = id(2), costAcct = id(3), gainAcct = id(4);
const ledgerBook = decodeBook(JSON.stringify({
  format: 'xml', rootId: root, templateRootId: '',
  accounts: [
    { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
    acct(bank, 'Bank', 'BANK'), acct(costAcct, 'Investments at cost', 'ASSET'), acct(gainAcct, 'Realized gains', 'INCOME'),
  ],
  transactions: [],
}));

test('a sale is queued in the ledger first, and a refused entry leaves the holdings and the result unchanged', async () => {
  const onQueue = jest.fn().mockResolvedValue(false);
  const { getByTestId, getByLabelText, queryByTestId } = render(
    <BusinessInvestmentsPanel companyId="c1" book={ledgerBook} data={data} disabled={false} onQueue={onQueue} />,
  );
  fireEvent.changeText(getByLabelText('Units sold'), '4');
  fireEvent.changeText(getByLabelText('Sale proceeds'), '500.00');
  fireEvent.press(getByTestId('sale-currency'));
  fireEvent.press(getByTestId(`sale-currency-${usd}`));
  fireEvent.press(getByTestId('sale-bank'));
  fireEvent.press(getByTestId(`sale-bank-${bank}`));
  fireEvent.press(getByTestId('sale-cost'));
  fireEvent.press(getByTestId(`sale-cost-${costAcct}`));
  fireEvent.press(getByTestId('sale-gain'));
  fireEvent.press(getByTestId(`sale-gain-${gainAcct}`));
  fireEvent.press(getByTestId('business-sell'));

  await waitFor(() => expect(onQueue).toHaveBeenCalledTimes(1));
  expect(onQueue.mock.calls[0][0].splits.map((s: { amount: string }) => s.amount)).toEqual(['500.00', '-400.00', '-100.00']);
  expect(queryByTestId('business-realized-gain')).toBeNull();
});
