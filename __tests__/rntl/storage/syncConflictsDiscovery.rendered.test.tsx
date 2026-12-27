/** Sync conflicts entry shows a real count badge and opens the conflicts section. */
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

const mockListItems = jest.fn();
const mockListStores = jest.fn();
jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItems(),
  listStoreConflicts: () => mockListStores(),
}));

import { SyncConflictsEntry } from '../../../src/screens/storage/SyncConflictsEntry';
import { useSyncConflictCount } from '../../../src/screens/storage/syncConflictCount';

beforeEach(() => {
  jest.clearAllMocks();
  mockListItems.mockReturnValue([]);
  mockListStores.mockResolvedValue([]);
  useSyncConflictCount.setState({ count: 0, loaded: false });
});

it('shows no conflicts and stays openable when the list is empty', async () => {
  const onPress = jest.fn();
  const view = render(<SyncConflictsEntry onPress={onPress} />);
  await waitFor(() => expect(view.getByText(/No conflicts/)).toBeTruthy());
  expect(view.queryByTestId('sync-conflicts-entry-badge')).toBeNull();
  fireEvent.press(view.getByTestId('sync-conflicts-entry'));
  expect(onPress).toHaveBeenCalledTimes(1);
});

it('shows the count badge when conflicts need a choice', async () => {
  mockListItems.mockReturnValue([{ kind: 'chat', id: 'c-peer-abcdef012345' }]);
  mockListStores.mockResolvedValue([{ id: 'atlas-journal@1', key: 'atlas-journal', name: 'Journal', replacedAt: 1 }]);
  const view = render(<SyncConflictsEntry onPress={jest.fn()} />);
  await waitFor(() => expect(view.getByTestId('sync-conflicts-entry-badge').props.children).toBe(2));
  expect(view.getByText(/2 conflicts need your choice/)).toBeTruthy();
});
