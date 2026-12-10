/** The project's reading queue as the person sees it in the draft tools: how many documents wait and which is next. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';
import { useProjectStore } from '../../../src/stores/projectStore';

jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => [{ id: 7, name: 'Zoning.pdf' }, { id: 3, name: 'Abstract notes.txt' }]),
  },
}));

it('lists the project documents still to read, in name order, with the next one', async () => {
  useProjectStore.setState({ projects: [{ id: 'proj-1', name: 'Lease', description: '', systemPrompt: '' } as never] });

  const screen = render(<DraftTools projectId="proj-1" historyKey="proj-1:doc-1" topic="Lease" text="" />);
  fireEvent.press(screen.getByTestId('draft-open-queue'));

  await waitFor(() => expect(screen.getByTestId('reading-queue-count')).toBeTruthy());
  expect(screen.getByTestId('reading-queue-count').props.children).toBe('2 documents to read');
  expect(screen.getByTestId('reading-queue-next').props.children).toBe('Next: Abstract notes.txt');
});
