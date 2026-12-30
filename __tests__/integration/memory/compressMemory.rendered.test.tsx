/** Saved facts are rewritten shorter only after the person agrees, numbers are never lost, and prompts can be kept small. */
jest.mock('../../../src/services/engines', () => ({ completeSmallTask: jest.fn(async () => 'Likes green tea and walking.\nRent is 900 due on day 3.') }));

import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { MemoryManager } from '../../../src/components/MemoryManager';
import { compressFacts } from '../../../src/memory/compressMemories';
import { useAboutMe } from '../../../src/stores/aboutMeStore';
import { memoryNotesForPrompt } from '../../../src/services/memoryPrompt';

const FACTS = ['The person really likes drinking green tea in the mornings.', 'The person also enjoys going for long walks.', 'Their rent is 900 and it is due on day 3 of the month.'];

it('keeps the originals when the shorter reply loses a number', async () => {
  expect(await compressFacts(FACTS, async () => 'Likes tea and walking.')).toEqual(FACTS);
});

it('shows the shorter list first, saves it on approval and can undo', async () => {
  useAboutMe.setState({ memories: FACTS, memoryRules: {} });
  const view = render(<MemoryManager />);
  fireEvent.press(view.getByTestId('memory-compress'));
  await waitFor(() => view.getByTestId('memory-proposal'));
  expect(useAboutMe.getState().memories).toEqual(FACTS);
  fireEvent.press(view.getByTestId('memory-compress-use'));
  expect(useAboutMe.getState().memories).toEqual(['Likes green tea and walking.', 'Rent is 900 due on day 3.']);
  fireEvent.press(view.getByTestId('memory-compress-undo'));
  expect(useAboutMe.getState().memories).toEqual(FACTS);
});

it('puts less into the prompt when prompts are kept small', () => {
  useAboutMe.setState({ memories: Array.from({ length: 60 }, (_, i) => `Fact number ${i} about the person and their week.`), memoryRules: {}, memoryMode: 'all', compactMemory: false });
  const length = () => memoryNotesForPrompt({ contextTokens: 8192, remote: false }, {}).about.length;
  const full = length();
  useAboutMe.getState().setCompactMemory(true);
  expect(length()).toBeLessThan(full / 2);
});
