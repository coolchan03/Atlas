/** The What's new card appears after a build change, opens release notes, and stays closed after Dismiss. */
import React from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';

jest.mock('../../src/utils/appVersion', () => ({ appVersionLabel: () => '0.613 (build 700)' }));

import { WhatsNewCard } from '../../src/components/WhatsNewCard';
import { WHATS_NEW_SEEN_KEY } from '../../src/services/whatsNew';

beforeEach(async () => {
  await AsyncStorage.clear();
});

it('shows notes after an update and closes them for good', async () => {
  await AsyncStorage.setItem(WHATS_NEW_SEEN_KEY, '0.613 (build 699)');
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  const view = render(<WhatsNewCard />);
  expect(await view.findByTestId('whats-new-card')).toBeTruthy();
  expect(view.getByText("What's new in 0.613")).toBeTruthy();
  expect(view.getByText(/First steps on Home includes Try a skill/)).toBeTruthy();
  fireEvent.press(view.getByTestId('whats-new-open-notes'));
  expect(open).toHaveBeenCalledWith(expect.stringContaining('/releases'));
  fireEvent.press(view.getByTestId('whats-new-dismiss'));
  await waitFor(() => expect(view.queryByTestId('whats-new-card')).toBeNull());
  expect(await AsyncStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe('0.613 (build 700)');
  open.mockRestore();
});

it('shows nothing on a first install', async () => {
  const view = render(<WhatsNewCard />);
  await waitFor(() => expect(view.queryByTestId('whats-new-card')).toBeNull());
  expect(await AsyncStorage.getItem(WHATS_NEW_SEEN_KEY)).toBe('0.613 (build 700)');
});
