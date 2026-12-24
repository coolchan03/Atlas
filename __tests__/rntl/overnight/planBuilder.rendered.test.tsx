import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { OvernightCard } from '../../../src/overnight/OvernightCard';
import { resetOvernightForTests, type OvernightActions } from '../../../src/overnight/overnight';
import { useProjectStore } from '../../../src/stores/projectStore';

const actions: OvernightActions = {
  briefing: jest.fn(async () => undefined),
  course: jest.fn(async () => 0),
  longRun: jest.fn(async () => 'done' as const),
  summaries: jest.fn(async () => 'done' as const),
  book: jest.fn(async () => 'done' as const),
  vacation: jest.fn(async () => 0),
  miniapp: jest.fn(async () => 'The page passed the checks.'),
  compact: jest.fn(async () => 0),
  stopStep: jest.fn(),
};

beforeEach(() => {
  resetOvernightForTests();
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Court cases' } as never] });
});

test('steps can be moved up and down, and a time or minute limit is set on the step it belongs to', () => {
  const { getByTestId, getByText, queryByText } = render(<OvernightCard actions={actions} />);

  fireEvent.press(getByTestId('overnight-add-briefing'));
  fireEvent.press(getByTestId('overnight-add-summaries-p1'));
  expect(getByText("1. Today's briefing")).toBeTruthy();

  fireEvent.press(getByTestId('plan-down-0'));
  expect(getByText('1. Summaries of Court cases')).toBeTruthy();
  expect(queryByText("2. Today's briefing")).toBeTruthy();

  fireEvent.changeText(getByTestId('plan-minutes-0'), '30');
  expect(getByText('1. Summaries of Court cases, up to 30 min')).toBeTruthy();
});

test('holding a project, or tapping it again, starts a book from its chats and files and adds the book to the plan', async () => {
  const { waitFor } = require('@testing-library/react-native');
  const projectActions = require('../../../src/writing/projectActions');
  const { useBookRuns } = require('../../../src/book/bookRun');
  useBookRuns.setState({ runs: [] });
  const spy = jest.spyOn(projectActions, 'startBookFromProject').mockImplementation(async () => {
    const runId = useBookRuns.getState().add({ projectId: 'p1', title: 'Court cases', premise: 'From the chats: a case' });
    return { runId, message: 'Started the book "Court cases" from 2 chats and 1 file.' };
  });
  const { getByTestId, getByText } = render(<OvernightCard actions={actions} />);

  fireEvent(getByTestId('overnight-add-summaries-p1'), 'longPress');
  await waitFor(() => expect(getByText(/Started the book "Court cases" from 2 chats and 1 file/)).toBeTruthy());
  expect(getByTestId('overnight-book-note')).toBeTruthy();
  expect(getByText('1. Book: Court cases')).toBeTruthy();

  fireEvent.press(getByTestId('overnight-add-summaries-p1'));
  expect(getByText('2. Summaries of Court cases')).toBeTruthy();
  fireEvent.press(getByTestId('overnight-add-summaries-p1'));
  await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
  spy.mockRestore();
});
