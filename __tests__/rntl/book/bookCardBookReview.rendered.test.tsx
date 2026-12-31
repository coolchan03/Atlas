/** The Write a book card offers proper PDF/EPUB export and old-book review for saved runs and existing project books. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BookCard } from '../../../src/book/BookCard';
import { useBookRuns } from '../../../src/book/bookRun';
import { useProjectStore } from '../../../src/stores/projectStore';
import { exportBookFile } from '../../../src/book/bookFormatExport';
import { reviewExistingBook } from '../../../src/book/existingBookReview';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/services/rag', () => ({ ragService: { saveProjectNote: jest.fn(async () => undefined), getDocumentsByProject: jest.fn(async () => []), readDocumentText: jest.fn(async () => '') } }));
jest.mock('../../../src/book/bookFormatExport', () => ({ exportBookFile: jest.fn() }));
jest.mock('../../../src/book/existingBookReview', () => ({ reviewExistingBook: jest.fn() }));

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'My novel' }] as never });
  (exportBookFile as jest.Mock).mockResolvedValue({
    ok: true, format: 'pdf', fileName: 'My novel.pdf', title: 'My novel', editorial: 'Manual export - not editorially reviewed.',
    message: 'Saved "My novel.pdf" as a PDF book. Manual export - not editorially reviewed.',
  });
  (reviewExistingBook as jest.Mock).mockResolvedValue({ ok: true, stage: 'saving', message: 'Review approved by the Final Editor. Saved "Book - Reviewed.md".' });
});

it('exports a saved book run as PDF and EPUB and reviews it once it is not still writing', async () => {
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'My novel', premise: 'A ship' });
  useBookRuns.getState().patch(id, { status: 'done', chapters: ['Chapter 1'], texts: { revision2: ['The end.'] }, stage: 10 });
  const screen = render(<BookCard />);
  expect(screen.getByText('Old and existing books')).toBeTruthy();

  fireEvent.press(screen.getByTestId(`book-export-pdf-${id}`));
  await waitFor(() => expect(exportBookFile).toHaveBeenCalledWith({ projectId: 'p1', runId: id, format: 'pdf' }));
  // The message appears after the export resolves, which is later than the call itself on a busy machine.
  await waitFor(() => expect(screen.getByTestId('book-action-notice').props.children).toContain('Saved "My novel.pdf"'));

  fireEvent.press(screen.getByTestId(`book-export-epub-${id}`));
  await waitFor(() => expect(exportBookFile).toHaveBeenCalledWith({ projectId: 'p1', runId: id, format: 'epub' }));

  fireEvent.press(screen.getByTestId(`book-review-${id}`));
  await waitFor(() => expect(reviewExistingBook).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', runId: id, onProgress: expect.any(Function) })));
  await waitFor(() => expect(screen.getByTestId('book-action-notice').props.children).toContain('Review approved by the Final Editor'));
});

it('disables export and review with a clear hint while a saved run is ready or still writing', () => {
  const id = useBookRuns.getState().add({ projectId: 'p1', title: 'My novel', premise: 'A ship' });
  const screen = render(<BookCard />);
  expect(screen.getByTestId(`book-export-pdf-${id}`).props.accessibilityState?.disabled ?? screen.getByTestId(`book-export-pdf-${id}`).props.disabled).toBe(true);
  expect(screen.getByTestId(`book-export-hint-${id}`).props.children).toContain('when the run has written text');
  useBookRuns.getState().patch(id, { status: 'running', chapters: ['Chapter 1'], texts: { draft3: ['Started'] } });
  expect(screen.getByTestId(`book-review-${id}`).props.accessibilityState?.disabled ?? screen.getByTestId(`book-review-${id}`).props.disabled).toBe(true);
});

it('exports and reviews an old book that has no saved run through the existing-books controls', async () => {
  const screen = render(<BookCard />);
  fireEvent.press(screen.getByTestId('book-existing-export-pdf'));
  await waitFor(() => expect(exportBookFile).toHaveBeenCalledWith({ projectId: 'p1', runId: undefined, format: 'pdf' }));

  fireEvent.press(screen.getByTestId('book-existing-export-epub'));
  await waitFor(() => expect(exportBookFile).toHaveBeenCalledWith({ projectId: 'p1', runId: undefined, format: 'epub' }));

  fireEvent.press(screen.getByTestId('book-existing-review'));
  await waitFor(() => expect(reviewExistingBook).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'p1', runId: undefined, onProgress: expect.any(Function) })));
  await waitFor(() => expect(screen.getByTestId('book-action-notice').props.children).toContain('Review approved'));
});

it('shows the reason in place when an export or review fails', async () => {
  (exportBookFile as jest.Mock).mockRejectedValueOnce(new Error('This book has no chapter text to export or review yet.'));
  (reviewExistingBook as jest.Mock).mockResolvedValueOnce({ ok: false, stage: 'critic', message: 'The critic could not finish: model failed.' });
  const screen = render(<BookCard />);
  fireEvent.press(screen.getByTestId('book-existing-export-pdf'));
  await waitFor(() => expect(screen.getByTestId('book-action-notice').props.children).toContain('no chapter text'));
  fireEvent.press(screen.getByTestId('book-existing-review'));
  await waitFor(() => expect(screen.getByTestId('book-action-notice').props.children).toContain('critic could not finish'));
});
