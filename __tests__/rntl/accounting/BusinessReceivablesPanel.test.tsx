import React from 'react';
import { render } from '@testing-library/react-native';
import { decodeBook } from '../../../src/accounting/book';
import { BusinessReceivablesPanel } from '../../../src/accounting/BusinessReceivablesPanel';

const id = (n: number) => n.toString(16).padStart(32, '0');
const root = id(1), ar = id(3), income = id(5), taxOut = id(7);
const cur = 'CURRENCY:USD';
const account = (guid: string, name: string, type: string) => ({ id: guid, name, type, parentId: root, commodity: cur });
const split = (n: number, accountId: string, value: string, memo = '') => ({ id: id(n), accountId, value, quantity: value, memo, reconciled: 'n' });

// One posted invoice: 108.00 owed by the customer, dated well before the test's "today".
const book = decodeBook(JSON.stringify({
  format: 'xml', rootId: root, templateRootId: '',
  accounts: [
    { id: root, name: 'Root', type: 'ROOT', parentId: '', commodity: '' },
    account(ar, 'Receivable', 'RECEIVABLE'), account(income, 'Sales', 'INCOME'), account(taxOut, 'Sales tax', 'LIABILITY'),
  ],
  transactions: [{
    id: id(20), date: '2026-01-01', description: 'Invoice INV-1001 Acme', currency: cur,
    splits: [split(21, ar, '108/1', 'INV:INV-1001'), split(22, income, '-100/1', 'Consulting'), split(23, taxOut, '-8/1', 'Tax INV-1001')],
  }],
}));

test('an open invoice appears in aging with its exact outstanding amount', () => {
  const { getByTestId } = render(<BusinessReceivablesPanel book={book} taxTables={[]} disabled={false} onQueue={jest.fn().mockResolvedValue(true)} />);
  expect(getByTestId('aging-INV-1001').props.children.join('')).toContain('INV-1001 · 108.00');
});
