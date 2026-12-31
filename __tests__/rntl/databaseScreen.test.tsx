import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { Alert } from 'react-native';
import { DatabaseScreen } from '../../src/database/DatabaseScreen';
import { useDbSettings } from '../../src/database/dbSettings';

jest.mock('../../src/study/engine', () => ({ askModel: jest.fn() }));
const { askModel } = jest.requireMock('../../src/study/engine') as { askModel: jest.Mock };

const g = globalThis as { atlasHost?: unknown };
const rows = { ok: true, columns: ['id', 'name'], rows: [[1, 'Ada'], [2, null]], truncated: false };
const schema = async () => ({ ok: true, tables: [{ name: 'people', type: 'table', columns: [{ name: 'id', type: 'INTEGER', primaryKey: true }, { name: 'name', type: 'TEXT', primaryKey: false }] }] });

afterEach(() => { delete g.atlasHost; useDbSettings.setState({ editMode: false, current: null }); jest.restoreAllMocks(); askModel.mockReset(); });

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
    schema,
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

  fireEvent.changeText(screen.getByTestId('db-sql'), 'SELECT * FROM nowhere');
  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(screen.getByTestId('db-error')).toBeTruthy());
  expect(screen.getByText(/Only SELECT queries run here/)).toBeTruthy();
  // A query that ran can be put back in the box; a refused one is not kept.
  fireEvent.press(screen.getByTestId('db-recent-0'));
  expect(screen.getByTestId('db-sql').props.value).toBe('SELECT * FROM "people"');
  expect(useDbSettings.getState().current).toBe('C:\\data\\sample.db');
});

it('is read only until edit mode is on, then shows the change and runs it only on a yes', async () => {
  const change = jest.fn(async () => ({ ok: true, changes: 1, backup: 'C:\\backups\\sample-1.db' }));
  g.atlasHost = { db: { pick: async () => 'C:\\data\\sample.db', schema, preview: async () => rows, query: jest.fn(async () => rows), change } };
  const screen = render(<DatabaseScreen />);
  fireEvent.press(screen.getByTestId('db-open'));
  await waitFor(() => expect(screen.getByTestId('db-table-people')).toBeTruthy());

  fireEvent.changeText(screen.getByTestId('db-sql'), "DELETE FROM people WHERE id = 2");
  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(screen.getByText(/Read only mode is on, so nothing was changed/)).toBeTruthy());
  expect(change).not.toHaveBeenCalled();

  fireEvent(screen.getByTestId('db-edit-mode'), 'valueChange', true);
  expect(useDbSettings.getState().editMode).toBe(true);
  let shown = '';
  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, m, buttons) => { shown = String(m); buttons?.find((b) => b.text === 'Cancel')?.onPress?.(); });
  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(screen.getByTestId('db-note').props.children).toBe('Nothing was changed.'));
  expect(shown).toContain('DELETE FROM people WHERE id = 2');
  expect(change).not.toHaveBeenCalled();

  jest.spyOn(Alert, 'alert').mockImplementationOnce((_t, _m, buttons) => { buttons?.find((b) => b.text === 'Run it')?.onPress?.(); });
  fireEvent.press(screen.getByTestId('db-run'));
  await waitFor(() => expect(screen.getByTestId('db-note').props.children).toBe('Done. 1 row changed. A backup from before is at C:\\backups\\sample-1.db.'));
  expect(change).toHaveBeenCalledWith('C:\\data\\sample.db', 'DELETE FROM people WHERE id = 2');
});

it('asks the AI in plain English, shows the query it wrote, and runs a read straight away', async () => {
  const query = jest.fn(async () => ({ ok: true, columns: ['n'], rows: [[2]], truncated: false }));
  g.atlasHost = { db: { pick: async () => 'C:\\data\\sample.db', schema, preview: async () => rows, query } };
  askModel.mockResolvedValueOnce('```sql\nSELECT COUNT(*) AS n FROM people;\n```');
  const screen = render(<DatabaseScreen />);
  fireEvent.press(screen.getByTestId('db-open'));
  await waitFor(() => expect(screen.getByTestId('db-table-people')).toBeTruthy());
  fireEvent.press(screen.getByTestId('db-input-ask'));
  fireEvent.changeText(screen.getByTestId('db-question'), 'how many people are there');
  fireEvent.press(screen.getByTestId('db-ask-go'));
  await waitFor(() => expect(query).toHaveBeenCalledWith('C:\\data\\sample.db', 'SELECT COUNT(*) AS n FROM people', { offset: 0, limit: 500 }));
  expect(screen.getByTestId('db-sql').props.value).toBe('SELECT COUNT(*) AS n FROM people');
  expect(String(askModel.mock.calls[0][1])).toContain('people(id INTEGER key, name TEXT)');
  expect(String(askModel.mock.calls[0][0])).toContain('SELECT only');
});

it('switches between SQL and Ask AI with Ctrl+Shift+A', async () => {
  const listeners: Array<(e: unknown) => void> = [];
  const target = globalThis as unknown as { addEventListener?: unknown; removeEventListener?: unknown };
  const had = { add: target.addEventListener, remove: target.removeEventListener };
  target.addEventListener = (_t: string, l: (e: unknown) => void) => { listeners.push(l); };
  target.removeEventListener = () => undefined;
  g.atlasHost = { db: { pick: async () => 'C:\\data\\sample.db', schema, preview: async () => rows, query: jest.fn(async () => rows) } };
  try {
    const screen = render(<DatabaseScreen />);
    fireEvent.press(screen.getByTestId('db-open'));
    await waitFor(() => expect(screen.getByTestId('db-sql')).toBeTruthy());
    const press = () => listeners.forEach((l) => l({ key: 'A', ctrlKey: true, metaKey: false, shiftKey: true, altKey: false, preventDefault: () => undefined }));
    const { act } = require('@testing-library/react-native');
    act(press);
    expect(screen.getByTestId('db-question')).toBeTruthy();
    act(press);
    expect(screen.getByTestId('db-sql')).toBeTruthy();
  } finally {
    target.addEventListener = had.add;
    target.removeEventListener = had.remove;
  }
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
