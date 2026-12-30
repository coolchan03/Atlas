/** A book written somewhere else is brought in from its file and forced through the critic, the writer and the editor. */
// Saved documents are indexed with a native embedding model, so the document store is faked here, as in existingBookReview.test.
jest.mock('../../../src/services/rag', () => ({ ragService: { saveProjectNote: jest.fn(async () => 1), getDocumentsByProject: jest.fn(async () => []), readDocumentText: jest.fn(async () => '') } }));

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { BookCard } from '../../../src/book/BookCard';
import { useProjectStore } from '../../../src/stores/projectStore';
import { manuscriptFromFiles } from '../../../src/book/bookSource';
import { reviewExistingBook } from '../../../src/book/existingBookReview';
import { writerBatches } from '../../../src/book/resilientTurns';

const STORY = `Chapter 1\nThe ship left at dawn. It was a very very cold morning.\n\nChapter 2\nThey reached land at last.`;

it('splits one file into its chapters and several files into one chapter each, in number order', () => {
  expect(manuscriptFromFiles([{ name: 'The Voyage.docx', text: STORY }]).chapters.map((c) => c.title)).toEqual(['Chapter 1', 'Chapter 2']);
  const many = manuscriptFromFiles([{ name: 'ch10.txt', text: 'Ten.' }, { name: 'ch2.txt', text: 'Two.' }]);
  expect(many.chapters.map((c) => c.title)).toEqual(['ch2', 'ch10']);
});

it('keeps each writer request small and never splits one paragraph', () => {
  const finding = (id: string, n: number) => ({ id: `${id}-${n}`, paragraphId: id }) as never;
  const batches = writerBatches([finding('p1', 1), finding('p2', 1), finding('p1', 2), finding('p3', 1)], () => 1500);
  expect(batches.map((b) => b.map((f: any) => f.id))).toEqual([['p1-1', 'p1-2'], ['p2-1'], ['p3-1']]);
});

it('finishes all three turns even when the model cannot read a part, and says so', async () => {
  const manuscript = manuscriptFromFiles([{ name: 'The Voyage.txt', text: STORY }]);
  let calls = 0;
  const options = {
    projectId: 'p1', manuscript, retryPauseMs: 0,
    reader: async ({ chunk }: { chunk: { chapterIndex: number } }) => { if (chunk.chapterIndex === 1) { calls += 1; throw new Error('no answer'); } return []; },
    writer: async () => ({ edits: [], conflicts: [] }),
  };
  const strict = await reviewExistingBook(options);
  expect(strict.ok).toBe(false);
  expect(calls).toBe(3);
  const forced = await reviewExistingBook({ ...options, finishAnyway: true });
  expect(forced.ok).toBe(true);
  expect(forced.editor?.status).toBe('needs-review');
  expect(forced.editor?.summary).toContain('could not read 1 part');
  expect(forced.revisedDocument).toBe('The Voyage - Revised draft.md');
});

it('offers to bring in a book and to force the review to the end', async () => {
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'My novel' }] as never });
  const screen = render(<BookCard />);
  expect(screen.getByTestId('book-import')).toBeTruthy();
  fireEvent.press(screen.getByTestId('book-existing-force'));
  await waitFor(() => expect(screen.getByTestId('book-action-notice')).toBeTruthy());
});
