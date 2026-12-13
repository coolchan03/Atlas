import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { DatabaseScreen } from '../../src/database/DatabaseScreen';

const g = globalThis as { atlasHost?: unknown };
const rows = { ok: true, columns: ['id', 'name'], rows: [[1, 'Ada'], [2, null]], truncated: false };

afterEach(() => { delete g.atlasHost; });

it('says it is Windows only when there is no desktop shell', () => {
  const screen = render(<DatabaseScreen />);
  expect(screen.getByTestId('db-unavailable')).toBeTruthy();
});

it('opens a file, lists its tables, shows rows, runs a query and shows a refusal as a message', async () => {
  const query = jest.fn()
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce({ ok: false, error: 'Only SELECT queries run here. This browser does not change the database.' });
  g.atlasHost = { db: {
    pick: async () => 'C:\\data\\sample.db',
    schema: async () => ({ ok: true, tables: [{ name: 'people', type: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT', primaryKey: false }] }] }),
    preview: async () => rows,
    query,
  } };
  const screen = render(<DatabaseScreen />);
  expect(screen.getByTestId('db-empty')).toBeTruthy();

  fireEvent.press(screen.getByTestId('db-open'));
  await waitFor(() => expect(screen.getByTestId('db-table-people')).toBeTruthy());

  fireEvent.press(screen.getByTestId('db-table-people'));
  await waitFor(() => expect(screen.getByText('Ada')).toBeTruthy());
  expect(screen.getByText('NULL')).toBeTruthy();

  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(query).toHaveBeenCalledTimes(1));

  fireEvent.changeText(screen.getByTestId('db-sql'), 'DELETE FROM people');
  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(screen.getByTestId('db-error')).toBeTruthy());
  expect(screen.getByText(/Only SELECT queries run here/)).toBeTruthy();
});
