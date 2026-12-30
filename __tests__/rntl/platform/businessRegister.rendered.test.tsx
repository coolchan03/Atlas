/** The business register: save a deliverable, copy the client version without internal notes, finish it, and see it on Today. */
import React from 'react';
import { Clipboard } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { RecordsTab } from '../../../src/practice/RecordsTab';
import { usePractice } from '../../../src/practice/practiceStore';
import { addMonths, completeRecords, saveRecord } from '../../../src/practice/register';
import { useBusinessDrafts } from '../../../src/practice/draftStore';

beforeEach(() => {
  usePractice.setState({ records: undefined, removed: undefined });
  useBusinessDrafts.setState({ drafts: {}, hidden: {} });
});

it('keeps a half-filled draft, saves it, copies it without internal notes and can undo a delete', () => {
  const copied = jest.spyOn(Clipboard, 'setString').mockImplementation(() => {});
  const first = render(<RecordsTab />);
  fireEvent.changeText(screen.getByTestId('record-field-title'), 'March books');
  first.unmount();
  render(<RecordsTab />);
  expect(screen.getByTestId('record-field-title').props.value).toBe('March books');

  fireEvent.changeText(screen.getByTestId('record-field-clientNote'), 'Ready Friday');
  fireEvent.changeText(screen.getByTestId('record-field-internalNote'), 'Fee is disputed');
  fireEvent.changeText(screen.getByTestId('record-field-due'), '2026-02-30');
  fireEvent.press(screen.getByTestId('record-save'));
  expect(screen.getByTestId('record-note')).toHaveTextContent('Use a real date in YYYY-MM-DD form.');
  fireEvent.changeText(screen.getByTestId('record-field-due'), '2026-04-03');
  fireEvent.press(screen.getByTestId('record-save'));

  const { id } = usePractice.getState().records![0];
  fireEvent.press(screen.getByTestId(`record-client-copy-${id}`));
  const text = copied.mock.calls[0][0];
  expect(text).toContain('Ready Friday');
  expect(text).not.toContain('Fee is disputed');

  fireEvent.press(screen.getByTestId(`record-select-${id}`));
  fireEvent.press(screen.getByTestId('record-bulk-delete'));
  expect(screen.queryByTestId(`record-${id}`)).toBeNull();
  expect(usePractice.getState().removed).toContain(id);
  fireEvent.press(screen.getByTestId('record-undo'));
  expect(screen.getByTestId(`record-${id}`)).toBeTruthy();
  expect(usePractice.getState().removed).not.toContain(id);
});

it('gives a repeating task its next date and keeps earlier template text', () => {
  expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
  const list = saveRecord([], { kind: 'admin', title: 'Reconcile', status: 'To do', due: '2026-03-15', fields: { every: 'Monthly' } });
  const done = completeRecords(list, new Set([list[0].id]));
  expect(done.map((r) => [r.status, r.due])).toEqual([['To do', '2026-04-15'], ['Done', '2026-03-15']]);

  const one = saveRecord([], { kind: 'template', title: 'Welcome', status: 'Approved', due: '', fields: { body: 'Hello' } });
  const two = saveRecord(one, { id: one[0].id, kind: 'template', title: 'Welcome', status: 'Approved', due: '', fields: { body: 'Hi there' } });
  expect(two[0].status).toBe('Draft');
  expect(two[0].versions![0].fields.body).toBe('Hello');
});
