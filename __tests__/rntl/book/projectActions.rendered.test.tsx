/**
 * A book kept as a folder inside the writing folder: the project screen offers to summarise it, start a book from it, or elaborate it, and
 * the Book card lists it by its path. Fakes only the model call and the document store.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ProjectActionsSection } from '../../../src/screens/ProjectActionsSection';
import { BookCard } from '../../../src/book/BookCard';
import { useBookRuns } from '../../../src/book/bookRun';
import { useProjectStore } from '../../../src/stores/projectStore';
import { completeSmallTask } from '../../../src/services/engines';
import { ragService } from '../../../src/services/rag';

jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));
jest.mock('../../../src/services/rag', () => ({
  ragService: { saveProjectNote: jest.fn(async () => undefined), getDocumentsByProject: jest.fn(), readDocumentText: jest.fn() },
}));

const DOCS: Record<string, { id: number; name: string }[]> = {
  writing: [],
  novel: [{ id: 1, name: 'Chapter 1' }, { id: 2, name: 'Summary' }],
  empty: [],
};
const TEXT: Record<number, string> = { 1: 'Mara finds the lighthouse locked.', 2: 'an old summary that must not be read back in' };

beforeEach(() => {
  jest.clearAllMocks();
  useBookRuns.setState({ runs: [] });
  useProjectStore.setState({ projects: [
    { id: 'writing', name: 'Writing' }, { id: 'novel', name: 'The Lighthouse', parentId: 'writing' }, { id: 'empty', name: 'Blank', parentId: 'writing' },
  ] as never });
  (ragService.getDocumentsByProject as jest.Mock).mockImplementation(async (id: string) => DOCS[id] ?? []);
  (ragService.readDocumentText as jest.Mock).mockImplementation(async (_id: string, doc: number) => TEXT[doc]);
});

it('summarises the whole writing folder from the books inside it and saves a Summary document', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue('Mara and the locked lighthouse.');
  const screen = render(<ProjectActionsSection projectId="writing" />);
  fireEvent.press(screen.getByTestId('project-action-summary'));

  await waitFor(() => expect(screen.getByTestId('project-action-result')).toBeTruthy());
  expect(screen.getByText(/Saved a summary of 1 document as "Summary"/)).toBeTruthy();
  const prompt = (completeSmallTask as jest.Mock).mock.calls[0][0][0].content as string;
  expect(prompt).toContain('Mara finds the lighthouse locked.');
  expect(prompt).not.toContain('an old summary');
  expect(ragService.saveProjectNote).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'writing', name: 'Summary', mode: 'replace' }));
});

it('starts a book from a folder with documents, and says so in place when there is nothing to read', async () => {
  const screen = render(<ProjectActionsSection projectId="novel" />);
  fireEvent.press(screen.getByTestId('project-action-book'));
  await waitFor(() => expect(screen.getByText(/Started the book "The Lighthouse"/)).toBeTruthy());
  expect(useBookRuns.getState().runs[0]).toMatchObject({ projectId: 'novel', title: 'The Lighthouse' });

  const blank = render(<ProjectActionsSection projectId="empty" />);
  fireEvent.press(blank.getByTestId('project-action-book'));
  await waitFor(() => expect(blank.getByText(/nothing in this project to read yet/)).toBeTruthy());
  expect(useBookRuns.getState().runs).toHaveLength(1);
});

it('lists a book inside the writing folder by its path and starts it from its documents when no idea is typed', async () => {
  const screen = render(<BookCard />);
  expect(screen.getByText('Writing / The Lighthouse')).toBeTruthy();
  fireEvent.press(screen.getByTestId('book-project-novel'));
  fireEvent.press(screen.getByTestId('book-add'));
  await waitFor(() => expect(useBookRuns.getState().runs).toHaveLength(1));
  expect(useBookRuns.getState().runs[0].premise).toContain('Mara finds the lighthouse locked.');

  fireEvent.press(screen.getByTestId('book-project-empty'));
  fireEvent.press(screen.getByTestId('book-add'));
  await waitFor(() => expect(screen.getByTestId('book-notice')).toBeTruthy());
  expect(useBookRuns.getState().runs).toHaveLength(1);
});
