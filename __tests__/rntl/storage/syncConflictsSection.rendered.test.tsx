/**
 * SyncConflictsSection: shows nothing when there are no conflicts; lists forked chats, projects and agents with
 * Keep original / Use the copy instead / Keep both; and lists replaced store copies with Put back and Dismiss.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

const mockListItem = jest.fn();
const mockListStore = jest.fn();
const mockResolve = jest.fn((..._args: unknown[]) => true);
const mockRestore = jest.fn(async (..._args: unknown[]) => true);
const mockDismiss = jest.fn(async (..._args: unknown[]) => true);

jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItem(),
  listStoreConflicts: () => mockListStore(),
  resolveItemConflict: (...args: unknown[]) => mockResolve(...args),
  restoreStoreConflict: (id: string) => mockRestore(id),
  dismissStoreConflict: (id: string) => mockDismiss(id),
}));

jest.mock('../../../src/components', () => ({
  Card: ({ children, style, testID }: any) => {
    const { View } = require('react-native');
    return <View style={style} testID={testID}>{children}</View>;
  },
}));

import { SyncConflictsSection } from '../../../src/screens/storage/SyncConflictsSection';

const chatConflict = { kind: 'chat' as const, id: 'chat-1-peer-abcdef012345', originalId: 'chat-1', label: 'Trip', hasOriginal: true };
const loneConflict = { kind: 'project' as const, id: 'p1-peer-abcdef012345', originalId: 'p1', label: 'Home', hasOriginal: false };

beforeEach(() => {
  jest.clearAllMocks();
  mockListItem.mockReturnValue([]);
  mockListStore.mockResolvedValue([]);
});

it('shows nothing when there are no conflicts', async () => {
  const view = render(<SyncConflictsSection />);
  await act(async () => {});
  expect(view.queryByTestId('sync-conflicts')).toBeNull();
});

it('resolves a forked chat with keep original, use the copy, or keep both', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts')).toBeTruthy());
  expect(view.getByText('Chat: Trip')).toBeTruthy();

  fireEvent.press(view.getByTestId(`conflict-keep-original-${chatConflict.id}`));
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'original' });
  fireEvent.press(view.getByTestId(`conflict-keep-fork-${chatConflict.id}`));
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'fork' });
  fireEvent.press(view.getByTestId(`conflict-keep-both-${chatConflict.id}`));
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'both' });
});

it('offers only keep the copy and keep both when the original is gone', async () => {
  mockListItem.mockReturnValue([loneConflict]);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts')).toBeTruthy());
  expect(view.queryByTestId(`conflict-keep-original-${loneConflict.id}`)).toBeNull();
  expect(view.getByTestId(`conflict-keep-fork-${loneConflict.id}`)).toBeTruthy();
  expect(view.getByTestId(`conflict-keep-both-${loneConflict.id}`)).toBeTruthy();
});

it('shows replaced store copies with plain names, puts one back after a yes, and dismisses one', async () => {
  mockListStore.mockResolvedValue([
    { id: 'atlas-journal@1000', key: 'atlas-journal', name: 'Journal', replacedAt: 1000 },
    { id: 'atlas-trips@2000', key: 'atlas-trips', name: 'Trips', replacedAt: 2000 },
  ]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByText(/Journal,/)).toBeTruthy());
  expect(view.getByText(/Trips,/)).toBeTruthy();

  fireEvent.press(view.getByTestId('conflict-restore-atlas-journal@1000'));
  expect(alert).toHaveBeenCalled();
  const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  await act(async () => { buttons.find((b) => b.text === 'Put back')!.onPress!(); });
  expect(mockRestore).toHaveBeenCalledWith('atlas-journal@1000');

  await act(async () => { fireEvent.press(view.getByTestId('conflict-dismiss-atlas-trips@2000')); });
  expect(mockDismiss).toHaveBeenCalledWith('atlas-trips@2000');
});
