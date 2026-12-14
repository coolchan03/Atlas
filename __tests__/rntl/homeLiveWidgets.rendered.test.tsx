import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { HomeShortcutsCard } from '../../src/screens/HomeScreen/HomeShortcutsCard';
import { useHomeShortcuts } from '../../src/screens/HomeScreen/homeShortcutStore';
import { useOfflineFeedStore } from '../../src/offlineFeed/feedStore';

const parentNavigate = jest.fn();
const navigation = { navigate: jest.fn(), getParent: () => ({ navigate: parentNavigate }) };
beforeEach(() => { parentNavigate.mockClear(); useHomeShortcuts.setState({ shortcuts: [] }); });

it('shows the offline feed as a live in-app widget that opens the feed', () => {
  useOfflineFeedStore.setState({ feeds: [{ id: 'f', topic: 'Space news', createdAt: 1, posts: [{ channel: 'r/space', title: 'Moon base' }] }] as never });
  useHomeShortcuts.setState({ shortcuts: [{ id: 'w', title: 'My feed', action: 'feed' }] });
  const view = render(<HomeShortcutsCard navigation={navigation} />);
  expect(view.getByText('Space news')).toBeTruthy();
  expect(view.getByText('r/space: Moon base')).toBeTruthy();
  fireEvent.press(view.getByTestId('home-live-feed'));
  expect(parentNavigate).toHaveBeenCalledWith('OfflineFeed', undefined);
});

it('makes an "Open a screen" widget that opens a Roundtable room', () => {
  const view = render(<HomeShortcutsCard navigation={navigation} />);
  fireEvent.press(view.getByTestId('home-add-shortcut'));
  fireEvent.press(view.getByText('Open a screen'));
  fireEvent.press(view.getByText('Mock interview'));
  fireEvent.press(view.getByTestId('home-save-shortcut'));
  const w = useHomeShortcuts.getState().shortcuts[0];
  expect(w).toEqual(expect.objectContaining({ action: 'open', target: 'room-mock-interview', title: 'Mock interview' }));
  fireEvent.press(view.getByTestId(`launch-shortcut-${w.id}`));
  expect(parentNavigate).toHaveBeenCalledWith('Roundtable', { formatId: 'mock-interview' });
});
