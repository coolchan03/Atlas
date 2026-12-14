/** The Bank statements part of a client: opens on tap, adds picked statements, shows the tie-out and saves a correction. */
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => [{ name: 'dec.pdf', uri: 'file:///picked/dec.pdf' }]),
  types: { pdf: 'application/pdf', images: 'image/*' },
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../src/atlasTools/deviceTools', () => ({ openFile: jest.fn(async () => 'Opened.') }));
jest.mock('../../src/practice/statementService', () => ({
  openBook: jest.fn(),
  addStatements: jest.fn(),
  correctVendor: jest.fn(),
  forgetStatement: jest.fn(),
  changeChart: jest.fn(),
  combinedCsvPath: () => '/ws/Clients/Acme/Bank statements/Acme all statements.csv',
}));
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ClientStatements } from '../../src/practice/ClientStatements';
import { addStatements, correctVendor, openBook } from '../../src/practice/statementService';
import { addStatement, emptyBook, viewBook, correct } from '../../src/accounting/bankStatements/clientBook';
import { processStatement } from '../../src/accounting/bankStatements/processStatement';
import { emptyRules } from '../../src/accounting/bankStatements/classify';
import type { Client } from '../../src/practice/clients';

const client = { id: 'c1', name: 'Acme' } as Client;
const page = { source: 'text' as const, text: `Statement period: December 1, 2025 through December 31, 2025
Beginning Balance 100.00
Ending Balance 85.15
12/05 Card Purchase SQ *JOES COFFEE Portland OR -14.85` };
const book = addStatement(emptyBook(), processStatement({ fileName: 'dec.pdf', pages: [page] }, emptyRules()), { id: 's1', at: 1 }).book;
const state = (b = book) => ({ folder: '/ws/Clients/Acme/Bank statements', book: b, views: viewBook(b) });

it('opens, adds statements and saves a correction for the client', async () => {
  (openBook as jest.Mock).mockResolvedValue(state(emptyBook()));
  (addStatements as jest.Mock).mockResolvedValue({ state: state(), results: [{ fileName: 'dec.pdf', outcome: 'added', text: 'Ties out.' }] });
  const coffee = viewBook(book)[0].rows[0];
  (correctVendor as jest.Mock).mockResolvedValue(state(correct(book, { key: coffee.vendorKey, direction: 'out', category: 'Supplies' })));
  const screen = render(<ClientStatements client={client} />);
  fireEvent.press(screen.getByTestId('stmt-show'));
  await waitFor(() => expect(openBook).toHaveBeenCalled());
  fireEvent.press(screen.getByTestId('stmt-add'));
  await waitFor(() => expect(screen.getByText('All 1 statements tie out')).toBeTruthy());
  expect(addStatements).toHaveBeenCalledWith(client, [{ name: 'dec.pdf', uri: 'file:///picked/dec.pdf' }], expect.any(Function));
  fireEvent.press(screen.getByTestId(`stmt-group-${coffee.vendorKey}`));
  fireEvent.press(screen.getByTestId(`stmt-cat-${coffee.vendorKey}-Supplies`));
  fireEvent.press(screen.getByTestId(`stmt-save-${coffee.vendorKey}`));
  await waitFor(() => expect(correctVendor).toHaveBeenCalledWith(client, { key: coffee.vendorKey, direction: 'out', vendor: "Joe's Coffee", category: 'Supplies' }));
});
