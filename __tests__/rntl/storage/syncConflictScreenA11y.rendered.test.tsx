/** Sync conflicts: error notices are alerts, and damaged dates never say "Invalid Date". */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';

const mockListItem = jest.fn();
const mockListStore = jest.fn();
const mockListReceipts = jest.fn();
const mockListDeferred = jest.fn();

jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItem(),
  listStoreConflicts: () => mockListStore(),
  resolveItemConflictRecorded: jest.fn(),
  resolveAllItemConflictsRecorded: jest.fn(),
  restoreStoreConflictRecorded: jest.fn(),
  dismissStoreConflictRecorded: jest.fn(),
  restoreAllStoreConflictsRecorded: jest.fn(),
  dismissAllStoreConflictsRecorded: jest.fn(),
}));
jest.mock('../../../src/services/nearbySync/conflictReceipts', () => ({
  listResolutionReceipts: () => mockListReceipts(),
}));
jest.mock('../../../src/services/nearbySync/conflictDetails', () => ({
  CONFLICT_TYPE_NAME: { chat: 'Chat', project: 'Project', agent: 'Agent' },
  conflictChoiceInfo: () => ({ known: true, localChoice: 'fork', remoteChoice: 'original' }),
  compareItemConflict: jest.fn(),
  compareStoreConflict: jest.fn(async () => undefined),
}));
jest.mock('../../../src/services/nearbySync/conflictWorkspace', () => ({
  resolveItemConflictMerged: jest.fn(),
}));
jest.mock('../../../src/services/nearbySync/conflictDefer', () => ({
  listDeferredConflicts: () => mockListDeferred(),
  deferConflict: jest.fn(),
  undeferConflict: jest.fn(),
  itemConflictKey: (kind: string, id: string) => `item:${kind}:${id}`,
  storeConflictKey: (id: string) => `store:${id}`,
}));

import { SyncConflictScreen } from '../../../src/screens/SyncConflictScreen';

beforeEach(() => {
  jest.clearAllMocks();
  mockListItem.mockReturnValue([]);
  mockListReceipts.mockResolvedValue([]);
  mockListDeferred.mockResolvedValue([]);
  mockListStore.mockResolvedValue([]);
});

it('announces a load failure as an alert', async () => {
  mockListStore.mockRejectedValueOnce(new Error('Could not read conflicts.'));
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('sync-conflict-notice')).toBeTruthy());
  const notice = view.getByTestId('sync-conflict-notice');
  expect(notice.props.children).toBe('Could not read conflicts.');
  expect(notice.props.accessibilityRole).toBe('alert');
  expect(notice.props.accessibilityLiveRegion).toBe('polite');
});

it('omits a damaged replaced date instead of showing Invalid Date', async () => {
  mockListStore.mockResolvedValue([{ id: 'store-1', key: 'journal', name: 'Journal', replacedAt: Number.NaN }]);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('sync-store-conflict-store-1')).toBeTruthy());
  expect(view.getByText(/Sync replaced this app data\. Your earlier copy is kept/)).toBeTruthy();
  expect(view.queryByText(/Invalid Date/)).toBeNull();
});
