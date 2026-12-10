/** A note on the next document is kept only when its quote is on the cited page. Only the document store is faked at the device boundary. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { ReadingQueuePanel } from '../../../src/writing/ReadingQueuePanel';
import { useReadingQueue } from '../../../src/researchDraft/readingQueueStore';

jest.mock('../../../src/writing/projectReadingQueue', () => ({
  projectReadingQueue: jest.fn(async () => ({
    queue: [{ id: 'doc-7', projectId: 'proj-1', title: 'lease.pdf', kind: 'pdf', status: 'queued' }],
    next: { id: 'doc-7', projectId: 'proj-1', title: 'lease.pdf', kind: 'pdf', status: 'queued' },
  })),
}));
jest.mock('../../../src/services/rag/database', () => ({
  ragDatabase: { getDocumentById: jest.fn(() => ({ id: 7, path: '/docs/lease.pdf' })) },
}));
jest.mock('../../../src/services/rag/pageChunks', () => ({
  pagedChunks: jest.fn(async () => [
    { content: '(p. 1) The lease starts in May and runs for twelve months.' },
    { content: '(p. 2) The deposit is the rent for two months, paid on signing.' },
  ]),
}));

beforeEach(() => useReadingQueue.setState({ items: [] }));

it('keeps a note whose quote is on the page, and refuses one that cites the wrong page', async () => {
  const screen = render(<ReadingQueuePanel projectId="proj-1" />);
  await waitFor(() => expect(screen.getByTestId('reading-note-form')).toBeTruthy());

  fireEvent.changeText(screen.getByTestId('reading-note-page'), '1');
  fireEvent.changeText(screen.getByTestId('reading-note-quote'), 'The deposit is the rent for two months');
  fireEvent.changeText(screen.getByTestId('reading-note-text'), 'deposit amount');
  fireEvent.press(screen.getByTestId('reading-note-check'));
  await waitFor(() => expect(screen.getByTestId('reading-note-result').props.children).toMatch(/^Not kept: the quote is not on page 1/));

  fireEvent.changeText(screen.getByTestId('reading-note-page'), '2');
  fireEvent.press(screen.getByTestId('reading-note-check'));
  await waitFor(() => expect(screen.getByTestId('reading-note-result').props.children).toBe('Kept on page 2.'));
  // The kept note is saved and listed under the document, so it is still there after the form clears.
  expect(screen.getByTestId('reading-note-saved').props.children).toMatch(/^p\. 2: "The deposit is the rent for two months" - deposit amount$/);
  expect(useReadingQueue.getState().notes).toHaveLength(1);
});
