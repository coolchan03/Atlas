/** The watch digest as the person sees it: a first check lists every document as new; a later check reports what changed or went. */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { DraftTools } from '../../../src/writing/DraftTools';
import { useProjectStore } from '../../../src/stores/projectStore';

const mockDocs = [{ id: 1, name: 'Terms.txt' }, { id: 2, name: 'Fees.txt' }];
let mockTexts: Record<number, string> = {};

jest.mock('../../../src/services/rag', () => ({
  ragService: {
    getDocumentsByProject: jest.fn(async () => mockDocs),
    readDocumentText: jest.fn(async (_p: string, id: number) => mockTexts[id] ?? ''),
  },
}));

beforeEach(() => {
  mockTexts = { 1: 'Rent is due on the first.', 2: 'The deposit is one month.' };
  useProjectStore.setState({ projects: [{ id: 'proj-2', name: 'Flat', description: '', systemPrompt: '' } as never] });
});

it('reports what is new, what changed and what went since the last check', async () => {
  const screen = render(<DraftTools projectId="proj-2" historyKey="proj-2:doc-1" topic="Flat" text="" />);
  fireEvent.press(screen.getByTestId('draft-open-watch'));

  fireEvent.press(screen.getByTestId('watch-digest-run'));
  await waitFor(() => expect(screen.getByTestId('watch-digest-summary')).toBeTruthy());
  expect(screen.getByTestId('watch-digest-summary').props.children).toBe('2 new, 0 changed, 0 removed, 0 unchanged.');

  mockTexts = { 1: 'Rent is due on the fifth.' };
  mockDocs.splice(1, 1);
  fireEvent.press(screen.getByTestId('watch-digest-run'));
  await waitFor(() => expect(screen.getByTestId('watch-changed-1')).toBeTruthy());
  expect(screen.getByTestId('watch-changed-1').props.children).toBe('Changed: Terms.txt');
  expect(screen.getByTestId('watch-removed-2')).toBeTruthy();
  expect(screen.getByTestId('watch-digest-summary').props.children).toBe('0 new, 1 changed, 1 removed, 0 unchanged.');
  mockDocs.push({ id: 2, name: 'Fees.txt' });
});
