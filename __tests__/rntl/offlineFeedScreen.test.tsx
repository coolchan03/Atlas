import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';
import { OfflineFeedScreen } from '../../src/offlineFeed/OfflineFeedScreen';
import { useOfflineFeedStore } from '../../src/offlineFeed/feedStore';
import { GENERATED_LABEL } from '../../src/offlineFeed/feedTypes';
import { completeSmallTask } from '../../src/services/engines';

jest.mock('../../src/services/engines', () => ({ completeSmallTask: jest.fn() }));

it('generates a feed on the named theme and shows every post with the generated label', async () => {
  (completeSmallTask as jest.Mock).mockResolvedValue(
    '[{"channel":"starters","author":"flour_fan","title":"Starter smells like pears","body":"Fed it twice.","comments":[{"author":"oven_ok","body":"Normal."}]}]',
  );
  useOfflineFeedStore.setState({ feeds: [] });
  const screen = render(<OfflineFeedScreen />);

  fireEvent.changeText(screen.getByTestId('feed-topic'), 'bread');
  fireEvent.press(screen.getByTestId('feed-generate'));

  await waitFor(() => expect(screen.getByText('Starter smells like pears')).toBeTruthy());
  expect(screen.getByTestId('feed-generated-label').props.children).toBe(GENERATED_LABEL);
  expect(useOfflineFeedStore.getState().feeds).toHaveLength(1);
});

it('searching inside a feed writes a new feed on what was typed, with a leading r/ taken off', async () => {
  (completeSmallTask as jest.Mock).mockReset();
  (completeSmallTask as jest.Mock)
    .mockResolvedValueOnce('[{"channel":"starters","author":"flour_fan","title":"Starter smells like pears","body":"Fed it twice.","comments":[]}]')
    .mockResolvedValueOnce('[{"channel":"chess","author":"rook_ok","title":"Is the Italian still worth learning","body":"Asking for a friend.","comments":[]}]');
  useOfflineFeedStore.setState({ feeds: [] });
  const screen = render(<OfflineFeedScreen />);
  fireEvent.changeText(screen.getByTestId('feed-topic'), 'bread');
  fireEvent.press(screen.getByTestId('feed-generate'));
  await waitFor(() => expect(screen.getByText('Starter smells like pears')).toBeTruthy());

  fireEvent.changeText(screen.getByTestId('feed-search'), 'r/chess openings');
  fireEvent(screen.getByTestId('feed-search'), 'submitEditing');

  await waitFor(() => expect(screen.getByText('Is the Italian still worth learning')).toBeTruthy());
  expect(useOfflineFeedStore.getState().feeds.map((f) => f.topic)).toEqual(expect.arrayContaining(['bread', 'chess openings']));
});
