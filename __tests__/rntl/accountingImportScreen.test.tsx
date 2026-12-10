import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import RNFS from 'react-native-fs';
import { AccountingImportScreen } from '../../src/accounting/AccountingImportScreen';
import { pickFiles } from '../../src/learning/documents';
import { companyBook, rememberRules, scopeFor } from '../../src/accounting/workspace';

jest.mock('react-native-fs', () => ({ readFile: jest.fn() }));
jest.mock('../../src/learning/documents', () => ({ pickFiles: jest.fn() }));
jest.mock('../../src/accounting/workspace', () => ({
  scopeFor: jest.fn(),
  companyBook: jest.fn(),
  rememberRules: jest.fn(),
}));

const CSV = 'date,amount,description\n01/05/2026,-12.50,ACME HARDWARE #4411\n01/06/2026,-3.00,CORNER CAFE\n';
const cur = 'CURRENCY:USD';

it('imports a statement, sends unknown vendors to review, and learns the rule when the user picks an account', async () => {
  (scopeFor as jest.Mock).mockReturnValue({
    scope: { companyId: 'c1', accountId: 'bank1', companyName: 'Farm', accountName: 'Checking', commodity: cur },
    rules: {},
  });
  (companyBook as jest.Mock).mockResolvedValue({
    format: 'xml',
    rootId: 'root',
    accounts: [
      { id: 'bank1', name: 'Checking', type: 'BANK', parentId: 'root', commodity: cur },
      { id: 'exp1', name: 'Hardware', type: 'EXPENSE', parentId: 'root', commodity: cur },
    ],
    transactions: [{ id: 't1', date: '2026-01-05', description: 'Opening', currency: cur, splits: [{ id: 's1', accountId: 'bank1', value: '10000/100', quantity: '10000/100', memo: '', reconciled: 'n' }] }],
  });
  (pickFiles as jest.Mock).mockResolvedValue([{ path: '/docs/bank.csv', name: 'bank.csv', size: 90 }]);
  (RNFS.readFile as jest.Mock).mockResolvedValue(CSV);
  (rememberRules as jest.Mock).mockResolvedValue(undefined);

  const screen = render(<AccountingImportScreen route={{ params: { companyId: 'c1', accountId: 'bank1' } }} />);
  fireEvent.press(screen.getByTestId('import-pick'));

  await waitFor(() => expect(screen.getByTestId('review-line-bank-0')).toBeTruthy());
  expect(screen.getByTestId('import-summary').props.children).toBe('bank.csv: 0 categorized, 2 to review');

  fireEvent.press(screen.getAllByTestId('review-account-exp1')[0]);

  await waitFor(() => expect(screen.getByTestId('import-summary').props.children).toBe('bank.csv: 1 categorized, 1 to review'));
  expect(rememberRules).toHaveBeenCalledWith(expect.objectContaining({ accountId: 'bank1' }), { 'acme hardware': 'exp1' });
  expect(screen.queryByTestId('review-line-bank-0')).toBeNull();
});
