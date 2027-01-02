/** A failed conflict read must not look like "no conflicts" or keep an old count. */
const mockListItemConflicts = jest.fn();
const mockListStoreConflicts = jest.fn();

jest.mock('../../../src/services/nearbySync/conflicts', () => ({
  listItemConflicts: () => mockListItemConflicts(),
  listStoreConflicts: () => mockListStoreConflicts(),
}));

import { useSyncConflictCount } from '../../../src/screens/storage/syncConflictCount';

beforeEach(() => {
  jest.clearAllMocks();
  useSyncConflictCount.setState({ count: 0, loaded: false });
});

it('clears the count and marks it not loaded when reading conflicts fails', async () => {
  mockListItemConflicts.mockReturnValue([{ id: 'c1' }]);
  mockListStoreConflicts.mockResolvedValue([]);
  expect(await useSyncConflictCount.getState().refresh()).toBe(1);
  expect(useSyncConflictCount.getState()).toMatchObject({ count: 1, loaded: true });

  mockListItemConflicts.mockImplementation(() => { throw new Error('sync storage unavailable'); });
  expect(await useSyncConflictCount.getState().refresh()).toBe(0);
  expect(useSyncConflictCount.getState()).toMatchObject({ count: 0, loaded: false });

  mockListItemConflicts.mockReturnValue([]);
  mockListStoreConflicts.mockResolvedValue([{ id: 's1' }]);
  expect(await useSyncConflictCount.getState().refresh()).toBe(1);
  expect(useSyncConflictCount.getState()).toMatchObject({ count: 1, loaded: true });
});

it('reports a loaded count from a mounted section and resets it when asked', () => {
  useSyncConflictCount.getState().report(3);
  expect(useSyncConflictCount.getState()).toMatchObject({ count: 3, loaded: true });
  useSyncConflictCount.getState().reset();
  expect(useSyncConflictCount.getState()).toMatchObject({ count: 0, loaded: false });
});
