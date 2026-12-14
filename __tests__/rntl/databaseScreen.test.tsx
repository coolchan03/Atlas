import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { DatabaseScreen } from '../../src/database/DatabaseScreen';

const g = globalThis as { atlasHost?: unknown };
const rows = { ok: true, columns: ['id', 'name'], rows: [[1, 'Ada'], [2, null]], truncated: false };

afterEach(() => { delete g.atlasHost; });

it('says it is not available when there is no host', () => {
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

it('shows 500 rows at a time of a bigger table, loads more, and copies every row', async () => {
  const size = 1200;
  const all = Array.from({ length: size }, (_, i) => [i, `row ${i}`]);
  const page = jest.fn(async (_f: string, _what: string, p?: { offset?: number; limit?: number }) => {
    const offset = p?.offset ?? 0;
    const limit = p?.limit ?? 500;
    return { ok: true, columns: ['id', 'name'], rows: all.slice(offset, offset + limit), truncated: offset + limit < size, offset, total: size };
  });
  g.atlasHost = { db: {
    pick: async () => 'C:\\data\\big.db',
    schema: async () => ({ ok: true, tables: [{ name: 'big', type: 'table', columns: [] }] }),
    preview: page,
    query: page,
  } };
  const { Clipboard } = require('react-native');
  const setString = jest.spyOn(Clipboard, 'setString').mockImplementation(() => undefined);
  const screen = render(<DatabaseScreen />);
  fireEvent.press(screen.getByTestId('db-open'));
  await waitFor(() => expect(screen.getByTestId('db-table-big')).toBeTruthy());
  fireEvent.press(screen.getByTestId('db-table-big'));
  await waitFor(() => expect(screen.getByTestId('db-count').props.children).toBe('Showing 500 of 1,200 rows.'));

  fireEvent.press(screen.getByTestId('db-more'));
  await waitFor(() => expect(screen.getByTestId('db-count').props.children).toBe('Showing 1,000 of 1,200 rows.'));
  expect(page).toHaveBeenLastCalledWith('C:\\data\\big.db', 'big', { offset: 500, limit: 500 });

  fireEvent.press(screen.getByTestId('db-more'));
  await waitFor(() => expect(screen.getByTestId('db-count').props.children).toBe('Showing 1,200 of 1,200 rows.'));
  expect(screen.queryByTestId('db-more')).toBeNull();

  fireEvent.press(screen.getByTestId('db-copy'));
  await waitFor(() => expect(setString).toHaveBeenCalled());
  expect(String(setString.mock.calls[0][0]).split('\r\n')).toHaveLength(size + 1);
  setString.mockRestore();
});
