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
const mockResolveAll = jest.fn((..._args: unknown[]) => 2);
const mockRestore = jest.fn(async (..._args: unknown[]) => true);
const mockDismiss = jest.fn(async (..._args: unknown[]) => true);
const mockRestoreAll = jest.fn(async () => 2);
const mockDismissAll = jest.fn(async () => 2);

jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItem(),
  listStoreConflicts: () => mockListStore(),
  resolveItemConflict: (...args: unknown[]) => mockResolve(...args),
  resolveAllItemConflicts: (...args: unknown[]) => mockResolveAll(...args),
  restoreStoreConflict: (id: string) => mockRestore(id),
  dismissStoreConflict: (id: string) => mockDismiss(id),
  restoreAllStoreConflicts: () => mockRestoreAll(),
  dismissAllStoreConflicts: () => mockDismissAll(),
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

it('shows an honest empty state when opened from the Sync conflicts link', async () => {
  const view = render(<SyncConflictsSection alwaysShow />);
  await act(async () => {});
  expect(view.getByTestId('sync-conflicts')).toBeTruthy();
  expect(view.getByTestId('sync-conflicts-empty')).toBeTruthy();
  expect(view.getByTestId('sync-conflict-count').props.children.join('')).toContain('No sync conflicts');
  expect(view.queryByTestId('sync-conflicts-badge')).toBeNull();
});

it('shows a count badge on the section when conflicts exist', async () => {
  mockListItem.mockReturnValue([chatConflict, loneConflict]);
  const view = render(<SyncConflictsSection alwaysShow />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts-badge')).toBeTruthy());
  expect(view.getByTestId('sync-conflicts-badge').props.children).toBe(2);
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

it('shows a conflict count and bulk actions when several conflicts exist, and asks before settling them all', async () => {
  mockListItem.mockReturnValue([
    { ...chatConflict, updatedAt: '2026-01-02T00:00:00.000Z' },
    loneConflict,
  ]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts')).toBeTruthy());
  expect(view.getByTestId('sync-conflict-count').props.children.join('')).toContain('2 conflicts');
  expect(view.getByTestId('conflicts-bulk-items')).toBeTruthy();

  fireEvent.press(view.getByTestId('conflicts-all-original'));
  expect(alert).toHaveBeenCalledWith('Keep all originals?', expect.any(String), expect.any(Array));
  const buttons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  await act(async () => { buttons.find((b) => b.text === 'Keep originals')!.onPress!(); });
  expect(mockResolveAll).toHaveBeenCalledWith('original');

  fireEvent.press(view.getByTestId('conflicts-all-fork'));
  fireEvent.press(view.getByTestId('conflicts-all-both'));
  expect(alert).toHaveBeenCalledWith('Use all copies?', expect.any(String), expect.any(Array));
  expect(alert).toHaveBeenCalledWith('Keep both for all?', expect.any(String), expect.any(Array));
});

it('offers bulk put back and dismiss for several replaced stores', async () => {
  mockListStore.mockResolvedValue([
    { id: 'atlas-journal@1000', key: 'atlas-journal', name: 'Journal', replacedAt: 1000 },
    { id: 'atlas-trips@2000', key: 'atlas-trips', name: 'Trips', replacedAt: 2000 },
  ]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('store-conflicts-restore-all')).toBeTruthy());

  fireEvent.press(view.getByTestId('store-conflicts-restore-all'));
  const restoreButtons = alert.mock.calls[0][2] as Array<{ text: string; onPress?: () => void }>;
  await act(async () => { restoreButtons.find((b) => b.text === 'Put all back')!.onPress!(); });
  expect(mockRestoreAll).toHaveBeenCalled();

  fireEvent.press(view.getByTestId('store-conflicts-dismiss-all'));
  const dismissButtons = alert.mock.calls[1][2] as Array<{ text: string; onPress?: () => void }>;
  await act(async () => { dismissButtons.find((b) => b.text === 'Dismiss all')!.onPress!(); });
  expect(mockDismissAll).toHaveBeenCalled();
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
