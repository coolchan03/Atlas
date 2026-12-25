/**
 * SyncConflictsSection: shows nothing when there are no conflicts; lists forked chats, projects and agents with
 * Keep original / Use the copy instead / Keep both; lists replaced store copies with Put back and Dismiss; asks before
 * an irreversible choice; shows resolution receipts and updates counts without a restart.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

const mockListItem = jest.fn();
const mockListStore = jest.fn();
const mockListReceipts = jest.fn();
const mockResolve = jest.fn();
const mockResolveAll = jest.fn();
const mockRestore = jest.fn();
const mockDismiss = jest.fn();
const mockRestoreAll = jest.fn();
const mockDismissAll = jest.fn();

jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItem(),
  listStoreConflicts: () => mockListStore(),
  resolveItemConflictRecorded: (...args: unknown[]) => mockResolve(...args),
  resolveAllItemConflictsRecorded: (...args: unknown[]) => mockResolveAll(...args),
  restoreStoreConflictRecorded: (id: string) => mockRestore(id),
  dismissStoreConflictRecorded: (id: string) => mockDismiss(id),
  restoreAllStoreConflictsRecorded: () => mockRestoreAll(),
  dismissAllStoreConflictsRecorded: () => mockDismissAll(),
}));

jest.mock('../../../src/services/nearbySync/conflictReceipts', () => ({
  listResolutionReceipts: () => mockListReceipts(),
}));

jest.mock('../../../src/components', () => ({
  Card: ({ children, style, testID }: any) => {
    const { View } = require('react-native');
    return <View style={style} testID={testID}>{children}</View>;
  },
}));

import { SyncConflictsSection } from '../../../src/screens/storage/SyncConflictsSection';
import { useSyncConflictCount } from '../../../src/screens/storage/syncConflictCount';

const chatConflict = { kind: 'chat' as const, id: 'chat-1-peer-abcdef012345', originalId: 'chat-1', label: 'Trip', hasOriginal: true };
const loneConflict = { kind: 'project' as const, id: 'p1-peer-abcdef012345', originalId: 'p1', label: 'Home', hasOriginal: false };
const journal = { id: 'atlas-journal@1000', key: 'atlas-journal', name: 'Journal', replacedAt: 1000 };
const trips = { id: 'atlas-trips@2000', key: 'atlas-trips', name: 'Trips', replacedAt: 2000 };

type AlertButton = { text: string; onPress?: () => void };
const buttonsFrom = (alert: jest.SpyInstance, call = 0) => alert.mock.calls[call][2] as AlertButton[];
const pressAlertButton = async (alert: jest.SpyInstance, text: string, call = 0) => {
  await act(async () => { buttonsFrom(alert, call).find((b) => b.text === text)!.onPress!(); });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockListItem.mockReturnValue([]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  mockResolve.mockResolvedValue({ changed: true });
  mockResolveAll.mockResolvedValue({ changed: 2 });
  mockRestore.mockResolvedValue({ changed: true });
  mockDismiss.mockResolvedValue({ changed: true });
  mockRestoreAll.mockResolvedValue({ changed: 2 });
  mockDismissAll.mockResolvedValue({ changed: 2 });
  useSyncConflictCount.setState({ count: 0, loaded: false });
});

afterEach(() => { jest.restoreAllMocks(); });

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

it('asks before settling one forked chat, and keeps both without a question', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts')).toBeTruthy());
  expect(view.getByText('Chat: Trip')).toBeTruthy();

  fireEvent.press(view.getByTestId(`conflict-keep-original-${chatConflict.id}`));
  expect(alert).toHaveBeenCalledWith('Keep the original?', expect.stringContaining('is removed'), expect.any(Array));
  expect(mockResolve).not.toHaveBeenCalled();
  await pressAlertButton(alert, 'Keep original', 0);
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'original' });

  fireEvent.press(view.getByTestId(`conflict-keep-fork-${chatConflict.id}`));
  expect(alert).toHaveBeenCalledWith('Use the copy instead?', expect.stringContaining('replaces the original'), expect.any(Array));
  await pressAlertButton(alert, 'Use copy', 1);
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'fork' });

  fireEvent.press(view.getByTestId(`conflict-keep-both-${chatConflict.id}`));
  expect(alert).toHaveBeenCalledTimes(2);
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'both' });
});

it('does nothing when the confirmation is cancelled', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts')).toBeTruthy());
  fireEvent.press(view.getByTestId(`conflict-keep-original-${chatConflict.id}`));
  const cancel = buttonsFrom(alert, 0).find((b) => b.text === 'Cancel')!;
  expect(cancel.onPress).toBeUndefined();
  expect(mockResolve).not.toHaveBeenCalled();
});

it('updates the conflict count without a restart after a choice', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  mockResolve.mockImplementation(async () => { mockListItem.mockReturnValue([]); return { changed: true }; });
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection alwaysShow />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts-badge')).toBeTruthy());
  fireEvent.press(view.getByTestId(`conflict-keep-original-${chatConflict.id}`));
  await pressAlertButton(alert, 'Keep original', 0);
  await waitFor(() => expect(view.queryByTestId('sync-conflicts-badge')).toBeNull());
  expect(view.getByTestId('sync-conflict-count').props.children.join('')).toContain('No sync conflicts');
  expect(useSyncConflictCount.getState().count).toBe(0);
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
  await pressAlertButton(alert, 'Keep originals', 0);
  expect(mockResolveAll).toHaveBeenCalledWith('original');

  fireEvent.press(view.getByTestId('conflicts-all-fork'));
  fireEvent.press(view.getByTestId('conflicts-all-both'));
  expect(alert).toHaveBeenCalledWith('Use all copies?', expect.any(String), expect.any(Array));
  expect(alert).toHaveBeenCalledWith('Keep both for all?', expect.any(String), expect.any(Array));
  expect(buttonsFrom(alert, 2).find((b) => b.text === 'Keep both')!.onPress).toBeDefined();
});

it('offers bulk put back and dismiss for several replaced stores, each after a yes', async () => {
  mockListStore.mockResolvedValue([journal, trips]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByTestId('store-conflicts-restore-all')).toBeTruthy());

  fireEvent.press(view.getByTestId('store-conflicts-restore-all'));
  await pressAlertButton(alert, 'Put all back', 0);
  expect(mockRestoreAll).toHaveBeenCalled();

  fireEvent.press(view.getByTestId('store-conflicts-dismiss-all'));
  await pressAlertButton(alert, 'Dismiss all', 1);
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

it('shows replaced store copies with plain names, puts one back after a yes, and dismisses one after a yes', async () => {
  mockListStore.mockResolvedValue([journal, trips]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictsSection />);
  await waitFor(() => expect(view.getByText(/Journal,/)).toBeTruthy());
  expect(view.getByText(/Trips,/)).toBeTruthy();

  fireEvent.press(view.getByTestId('conflict-restore-atlas-journal@1000'));
  expect(alert).toHaveBeenCalledWith('Put this version back?', expect.any(String), expect.any(Array));
  await pressAlertButton(alert, 'Put back', 0);
  expect(mockRestore).toHaveBeenCalledWith('atlas-journal@1000');

  fireEvent.press(view.getByTestId('conflict-dismiss-atlas-trips@2000'));
  expect(alert).toHaveBeenCalledWith('Dismiss this replaced version?', expect.stringContaining('kept copy of Trips'), expect.any(Array));
  expect(mockDismiss).not.toHaveBeenCalled();
  await pressAlertButton(alert, 'Dismiss', 1);
  expect(mockDismiss).toHaveBeenCalledWith('atlas-trips@2000');
});

it('shows the latest resolution and a short history of recent choices', async () => {
  mockListReceipts.mockResolvedValue([
    { id: 'chat:c1@2000', kind: 'chat', targetId: 'c1', label: 'Trip', choice: 'original', resolvedAt: 2000, count: 1, summary: 'Kept the original "Trip".' },
    { id: 'store:s1@1000', kind: 'store', targetId: 's1', label: 'Journal', choice: 'restore', resolvedAt: 1000, count: 1, summary: 'Put back the earlier version of Journal.' },
  ]);
  const view = render(<SyncConflictsSection alwaysShow />);
  await waitFor(() => expect(view.getByTestId('sync-resolution-history')).toBeTruthy());
  expect(view.getByTestId('sync-last-resolution').props.children).toContain('Last: Kept the original "Trip".');
  expect(view.getByTestId('sync-resolution-store:s1@1000').props.children).toContain('Put back the earlier version of Journal.');
});
