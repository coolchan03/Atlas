/** Client statements: failed removal and chart saves show a specific error, keep edits, and can be retried (audit finding 29). */
jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(async () => [{ name: 'dec.pdf', uri: 'file:///picked/dec.pdf' }]),
  types: { pdf: 'application/pdf', images: 'image/*' },
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
}));
jest.mock('../../../src/atlasTools/deviceTools', () => ({ openFile: jest.fn(async () => 'Opened.') }));
jest.mock('../../../src/practice/statementService', () => ({
  openBook: jest.fn(),
  addStatements: jest.fn(),
  correctVendor: jest.fn(),
  forgetStatement: jest.fn(),
  changeChart: jest.fn(),
  combinedCsvPath: () => '/ws/Clients/Acme/Bank statements/Acme all statements.csv',
}));

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ClientStatements } from '../../../src/practice/ClientStatements';
import { changeChart, forgetStatement, openBook } from '../../../src/practice/statementService';
import { addStatement, emptyBook, removeStatement, setChart, viewBook } from '../../../src/accounting/bankStatements/clientBook';
import { processStatement } from '../../../src/accounting/bankStatements/processStatement';
import { emptyRules } from '../../../src/accounting/bankStatements/classify';
import type { Client } from '../../../src/practice/clients';

const client = { id: 'c1', name: 'Acme' } as Client;
const page = { source: 'text' as const, text: `Statement period: December 1, 2025 through December 31, 2025
Beginning Balance 100.00
Ending Balance 85.15
12/05 Card Purchase SQ *JOES COFFEE Portland OR -14.85` };
const book = addStatement(emptyBook(), processStatement({ fileName: 'dec.pdf', pages: [page] }, emptyRules()), { id: 's1', at: 1 }).book;
const state = (b = book) => ({ folder: '/ws/Clients/Acme/Bank statements', book: b, views: viewBook(b) });

beforeEach(() => {
  jest.clearAllMocks();
});

it('shows a chart save error, keeps the edits, then saves and reopens the saved chart', async () => {
  // parseChart always appends the default catch-all category.
  const updated = setChart(book, ['Supplies', 'Meals', 'Uncategorized']);
  (openBook as jest.Mock).mockResolvedValue(state());
  (changeChart as jest.Mock).mockRejectedValueOnce(new Error('disk full')).mockResolvedValueOnce(state(updated));
  const screen = render(<ClientStatements client={client} />);
  fireEvent.press(screen.getByTestId('stmt-show'));
  await waitFor(() => expect(openBook).toHaveBeenCalled());
  await waitFor(() => expect(screen.getByTestId('stmt-chart-edit')).toBeTruthy());

  fireEvent.press(screen.getByTestId('stmt-chart-edit'));
  fireEvent.changeText(screen.getByTestId('stmt-chart'), 'Supplies\nMeals');
  fireEvent.press(screen.getByTestId('stmt-chart-save'));
  await waitFor(() => expect(screen.getByTestId('stmt-chart-error')).toBeTruthy());
  expect(screen.getByTestId('stmt-chart-error')).toHaveTextContent(/disk full/);
  expect(screen.getByTestId('stmt-chart-error')).toHaveTextContent(/edits are still here/);
  expect(screen.getByTestId('stmt-chart').props.value).toBe('Supplies\nMeals');
  expect(changeChart).toHaveBeenCalledWith(client, ['Supplies', 'Meals', 'Uncategorized']);

  fireEvent.press(screen.getByTestId('stmt-chart-save'));
  await waitFor(() => expect(screen.queryByTestId('stmt-chart')).toBeNull());
  expect(changeChart).toHaveBeenCalledTimes(2);
  fireEvent.press(screen.getByTestId('stmt-chart-edit'));
  expect(screen.getByTestId('stmt-chart').props.value).toBe('Supplies\nMeals\nUncategorized');
});

it('keeps the statement on a failed removal, reports why, and removes it on retry', async () => {
  (openBook as jest.Mock).mockResolvedValue(state());
  (forgetStatement as jest.Mock).mockRejectedValueOnce(new Error('file is busy')).mockResolvedValueOnce(state(removeStatement(book, 's1')));
  const screen = render(<ClientStatements client={client} />);
  fireEvent.press(screen.getByTestId('stmt-show'));
  await waitFor(() => expect(screen.getByTestId('stmt-s1')).toBeTruthy());

  fireEvent.press(screen.getByTestId('stmt-remove-s1'));
  await waitFor(() => expect(screen.getByTestId('stmt-remove-error')).toBeTruthy());
  expect(screen.getByTestId('stmt-remove-error')).toHaveTextContent(/file is busy/);
  expect(screen.getByTestId('stmt-remove-error')).toHaveTextContent(/statement was kept/);
  expect(screen.getByTestId('stmt-s1')).toBeTruthy();
  expect(forgetStatement).toHaveBeenCalledWith(client, 's1');

  fireEvent.press(screen.getByTestId('stmt-remove-s1'));
  await waitFor(() => expect(screen.queryByTestId('stmt-s1')).toBeNull());
  expect(screen.queryByTestId('stmt-remove-error')).toBeNull();
});
