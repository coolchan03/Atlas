/** The reading queue panel opens the note form for a real project queue item id (`<projectId>:doc-<id>`). */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { ReadingQueuePanel } from '../../../src/writing/ReadingQueuePanel';
import { useReadingQueue } from '../../../src/researchDraft/readingQueueStore';

jest.mock('../../../src/writing/projectReadingQueue', () => {
  const actual = jest.requireActual('../../../src/writing/projectReadingQueue');
  return {
    ...actual,
    projectReadingQueue: jest.fn(async () => ({
      queue: [{ id: 'proj-1:doc-7', projectId: 'proj-1', title: 'lease.pdf', kind: 'pdf', status: 'queued' }],
      next: { id: 'proj-1:doc-7', projectId: 'proj-1', title: 'lease.pdf', kind: 'pdf', status: 'queued' },
    })),
  };
});
jest.mock('../../../src/services/rag/database', () => ({
  ragDatabase: { getDocumentById: jest.fn(() => ({ id: 7, path: '/docs/lease.pdf' })) },
}));

beforeEach(() => useReadingQueue.setState({ items: [] }));

it('shows the reading note form for the next queued project document', async () => {
  const screen = render(<ReadingQueuePanel projectId="proj-1" />);
  await waitFor(() => expect(screen.getByTestId('reading-note-form')).toBeTruthy());
  expect(screen.getByText(/Add a note on lease\.pdf/)).toBeTruthy();
});
