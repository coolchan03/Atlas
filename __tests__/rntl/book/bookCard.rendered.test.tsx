/**
 * The Write a book card: add a book from an idea, see where it is, start it, and see a failure in place. Fakes only the model call and the
 * project document store.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BookCard } from '../../../src/book/BookCard';
import { useBookRuns } from '../../../src/book/bookRun';
import { useProjectStore } from '../../../src/stores/projectStore';
import { completeSmallTask } from '../../../src/services/engines';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/services/rag', () => ({ ragService: { saveProjectNote: jest.fn(async () => undefined), getDocumentsByProject: jest.fn(async () => []), readDocumentText: jest.fn(async () => '') } }));

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'My novel' }] as never });
});

it('adds a book from an idea and shows its stage', async () => {
  const screen = render(<BookCard />);
  fireEvent.changeText(screen.getByTestId('book-title'), 'The Storm');
  fireEvent.changeText(screen.getByTestId('book-idea'), 'A ship in a storm');
  fireEvent.press(screen.getByTestId('book-add'));

  await waitFor(() => expect(screen.getByText(/Started the book "The Storm"/)).toBeTruthy());
  expect(screen.getByText('The Storm: Ready')).toBeTruthy();
  expect(screen.getByText('Stage 1 of 10: Story bible')).toBeTruthy();
});

it('lets the person pick how long the story is and keeps that length on the run', async () => {
  const screen = render(<BookCard />);
  fireEvent.press(screen.getByTestId('book-length-short'));
  expect(screen.getByTestId('book-length-hint').props.children).toContain('Short story');
  fireEvent.changeText(screen.getByTestId('book-title'), 'Tiny Tale');
  fireEvent.changeText(screen.getByTestId('book-idea'), 'A small adventure');
  fireEvent.press(screen.getByTestId('book-add'));

  await waitFor(() => expect(screen.getByText(/Started the book "Tiny Tale"/)).toBeTruthy());
  const run = useBookRuns.getState().runs[0];
  expect(run.length).toBe('short');
  expect(screen.getByTestId(`book-run-length-${run.id}`).props.children).toContain('Short story');
});

it('does not add a second book for a project that already has one, and says why', async () => {
  useBookRuns.getState().add({ projectId: 'p1', title: 'First', premise: 'A ship' });
  const screen = render(<BookCard />);
  fireEvent.press(screen.getByTestId('book-add'));

  await waitFor(() => expect(screen.getByText(/already being written from this project/)).toBeTruthy());
  expect(useBookRuns.getState().runs).toHaveLength(1);
});

it('shows the reason in place when the model gives no chapter list', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Prose with no list.');
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'The Storm', premise: 'A ship' });
  const screen = render(<BookCard />);

  fireEvent.press(screen.getByTestId(`book-run-now-${id}`));

  await waitFor(() => expect(screen.getByTestId(`book-error-${id}`)).toBeTruthy());
  expect(screen.getByText(/outline has no chapter list/)).toBeTruthy();
  expect(screen.getByText('The Storm: Stopped with an error')).toBeTruthy();
});
