/**
 * Sync Conflict Resolution mini app: side-by-side versions, device labels, edit times, diff, merge rules,
 * deferral, bulk previews before confirmation, store restore/dismiss, receipts and confirmation of destructive choices.
 */
import React from 'react';
import { Alert } from 'react-native';
import { render, fireEvent, waitFor, act } from '@testing-library/react-native';

const mockListItem = jest.fn();
const mockListStore = jest.fn();
const mockListReceipts = jest.fn();
const mockResolve = jest.fn();
const mockResolveAll = jest.fn();
const mockMerge = jest.fn();
const mockRestore = jest.fn();
const mockDismiss = jest.fn();
const mockRestoreAll = jest.fn();
const mockDismissAll = jest.fn();
const mockListDeferred = jest.fn();
const mockDefer = jest.fn();
const mockUndefer = jest.fn();
const mockChoiceInfo = jest.fn();
const mockCompareItem = jest.fn();
const mockCompareStore = jest.fn();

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

jest.mock('../../../src/services/nearbySync/conflictDetails', () => ({
  CONFLICT_TYPE_NAME: { chat: 'Chat', project: 'Project', agent: 'Agent' },
  conflictChoiceInfo: (conflict: unknown) => mockChoiceInfo(conflict),
  compareItemConflict: (conflict: unknown) => mockCompareItem(conflict),
  compareStoreConflict: (conflict: unknown) => mockCompareStore(conflict),
}));

jest.mock('../../../src/services/nearbySync/conflictWorkspace', () => ({
  resolveItemConflictMerged: (...args: unknown[]) => mockMerge(...args),
}));

jest.mock('../../../src/services/nearbySync/conflictDefer', () => ({
  listDeferredConflicts: () => mockListDeferred(),
  deferConflict: (key: string, now?: number) => mockDefer(key, now),
  undeferConflict: (key: string) => mockUndefer(key),
  itemConflictKey: (kind: string, id: string) => `item:${kind}:${id}`,
  storeConflictKey: (id: string) => `store:${id}`,
}));

import { SyncConflictScreen } from '../../../src/screens/SyncConflictScreen';

const chatConflict = { kind: 'chat' as const, id: 'chat-1-peer-abcdef012345', originalId: 'chat-1', label: 'Trip', hasOriginal: true, updatedAt: '2026-01-02T00:00:00.000Z' };
const projectConflict = { kind: 'project' as const, id: 'p1-peer-abcdef012345', originalId: 'p1', label: 'Home', hasOriginal: true, updatedAt: '2026-01-03T00:00:00.000Z' };
const journal = { id: 'atlas-journal@1000', key: 'atlas-journal', name: 'Journal', replacedAt: 1000 };

const comparison = (overrides: Record<string, unknown> = {}) => ({
  kind: 'chat', label: 'Trip', affectedType: 'Chat',
  original: { device: 'Phone B', editedAt: '2026-01-03T00:00:00.000Z', text: '[user] base\n[user] remote edit' },
  copy: { device: 'Phone A', editedAt: '2026-01-02T00:00:00.000Z', text: '[user] base\n[user] local edit' },
  diff: [
    { kind: 'same', text: '[user] base' },
    { kind: 'removed', text: '[user] remote edit' },
    { kind: 'added', text: '[user] local edit' },
  ],
  added: 1, removed: 1, clockSkew: { suspect: false, note: '' }, canMerge: true, ...overrides,
});

const storeView = {
  name: 'Journal', earlierText: '{\n  "text": "mine"\n}', currentText: '{\n  "text": "theirs"\n}',
  diff: [{ kind: 'removed', text: '  "text": "mine"' }, { kind: 'added', text: '  "text": "theirs"' }],
  added: 1, removed: 1, clockSkew: { suspect: false, note: '' },
};

const KNOWN = { known: true, originalDevice: 'Phone B', copyDevice: 'Phone A', localChoice: 'fork', remoteChoice: 'original' };

type AlertButton = { text: string; onPress?: () => void };
const lastButtons = (alert: jest.SpyInstance): AlertButton[] => alert.mock.calls[alert.mock.calls.length - 1][2] as AlertButton[];
const pressAlert = async (alert: jest.SpyInstance, text: string) => {
  await act(async () => { lastButtons(alert).find((button) => button.text === text)!.onPress!(); });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockListDeferred.mockResolvedValue([]);
  mockDefer.mockResolvedValue(undefined);
  mockUndefer.mockResolvedValue(undefined);
  mockResolve.mockResolvedValue({ changed: true });
  mockResolveAll.mockResolvedValue({ changed: 2 });
  mockMerge.mockResolvedValue({ changed: true });
  mockRestore.mockResolvedValue({ changed: true });
  mockDismiss.mockResolvedValue({ changed: true });
  mockRestoreAll.mockResolvedValue({ changed: 2 });
  mockDismissAll.mockResolvedValue({ changed: 2 });
  mockChoiceInfo.mockReturnValue(KNOWN);
  mockCompareItem.mockImplementation((conflict: { kind: string; label: string }) => (
    conflict.kind === 'chat' ? comparison({ label: conflict.label })
      : comparison({ kind: 'project', label: conflict.label, affectedType: 'Project', canMerge: false, mergeReason: 'A project has no shared base to merge field by field. Keep one version or keep both.' })
  ));
  mockCompareStore.mockResolvedValue(storeView);
});

afterEach(() => { jest.restoreAllMocks(); });

it('shows an honest empty state when there are no conflicts', async () => {
  mockListItem.mockReturnValue([]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('sync-conflict-empty')).toBeTruthy());
  expect(view.getByTestId('sync-conflict-lead').props.children).toContain('No conflict needs a choice now');
});

it('compares both versions side by side with devices, diff and receipts, and confirms a keep choice', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([
    { id: 'chat:c1@2000', kind: 'chat', targetId: 'c1', label: 'Trip', choice: 'original', resolvedAt: 2000, count: 1, summary: 'Kept the original "Trip".' },
  ]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('conflict-comparison')).toBeTruthy());
  expect(String(view.getByTestId('sync-receipt-chat:c1@2000').props.children)).toContain('Kept the original "Trip".');
  expect(view.getByTestId('conflict-original-device').props.children).toBe('Phone B');
  expect(view.getByTestId('conflict-copy-device').props.children).toBe('Phone A');
  expect(view.getByTestId('conflict-versions-left-text').props.children).toContain('remote edit');
  expect(view.getByTestId('conflict-versions-right-text').props.children).toContain('local edit');
  expect(String(view.getByTestId('conflict-affected-type').props.children)).toContain('Chat · +1 added, -1 removed');
  expect(String(view.getByTestId('conflict-diff-line-1').props.children)).toContain('- [user] remote edit');
  expect(String(view.getByTestId('conflict-diff-line-2').props.children)).toContain('+ [user] local edit');

  const keepThisDevice = view.getByTestId(`conflict-keep-fork-${chatConflict.id}`);
  const keepOther = view.getByTestId(`conflict-keep-original-${chatConflict.id}`);
  expect(keepThisDevice.props.accessibilityLabel).toBe("Keep this device's version");
  expect(keepOther.props.accessibilityLabel).toBe("Keep the other device's version");
  fireEvent.press(keepThisDevice);
  expect(alert).toHaveBeenCalledWith('Use the copy instead?', expect.stringContaining('replaces the original'), expect.any(Array));
  expect(mockResolve).not.toHaveBeenCalled();
  await pressAlert(alert, 'Use copy');
  expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'fork' });

  fireEvent.press(view.getByTestId(`conflict-keep-both-${chatConflict.id}`));
  await waitFor(() => expect(mockResolve).toHaveBeenCalledWith('chat', chatConflict.id, { choice: 'both' }));
  expect(alert).toHaveBeenCalledTimes(1);
});

it('merges only when valid and shows why a merge is blocked', async () => {
  mockListItem.mockReturnValue([projectConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId(`conflict-merge-reason-${projectConflict.id}`)).toBeTruthy());
  expect(view.getByTestId(`conflict-merge-reason-${projectConflict.id}`).props.children).toContain('no shared base');
  const mergeButton = view.getByTestId(`conflict-merge-${projectConflict.id}`);
  expect(mergeButton.props.accessibilityState.disabled).toBe(true);
  fireEvent.press(mergeButton);
  expect(mockMerge).not.toHaveBeenCalled();
});

it('merges an append-only chat conflict from the compare panel', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId(`conflict-merge-${chatConflict.id}`)).toBeTruthy());
  fireEvent.press(view.getByTestId(`conflict-merge-${chatConflict.id}`));
  await waitFor(() => expect(mockMerge).toHaveBeenCalledWith('chat', chatConflict.id));
});

it('shows fallback labels when the device was not recorded for a conflict', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  mockChoiceInfo.mockReturnValue({ known: false, originalDevice: 'Device not recorded', copyDevice: 'Device not recorded' });
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId(`conflict-keep-original-${chatConflict.id}`)).toBeTruthy());
  expect(view.getByTestId(`conflict-keep-original-${chatConflict.id}`).props.accessibilityLabel).toBe('Keep original');
  expect(view.getByTestId(`conflict-keep-fork-${chatConflict.id}`).props.accessibilityLabel).toBe('Use the copy instead');
});

it('previews bulk actions before asking, and only resolves after the preview and the yes', async () => {
  mockListItem.mockReturnValue([chatConflict, projectConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('sync-bulk-original')).toBeTruthy());

  fireEvent.press(view.getByTestId('sync-bulk-original'));
  expect(view.getByTestId('sync-bulk-preview')).toBeTruthy();
  expect(view.getByTestId('sync-bulk-preview-list')).toBeTruthy();
  expect(view.getByText('• Chat: Trip')).toBeTruthy();
  expect(view.getByText('• Project: Home')).toBeTruthy();
  expect(alert).not.toHaveBeenCalled();
  expect(mockResolveAll).not.toHaveBeenCalled();

  fireEvent.press(view.getByTestId('sync-bulk-cancel'));
  expect(view.queryByTestId('sync-bulk-preview')).toBeNull();
  expect(mockResolveAll).not.toHaveBeenCalled();

  fireEvent.press(view.getByTestId('sync-bulk-original'));
  fireEvent.press(view.getByTestId('sync-bulk-continue'));
  expect(alert).toHaveBeenCalledWith('Keep all originals?', expect.any(String), expect.any(Array));
  expect(mockResolveAll).not.toHaveBeenCalled();
  await pressAlert(alert, 'Keep originals');
  expect(mockResolveAll).toHaveBeenCalledWith('original');
});

it('defers a conflict for later and shows it again when deferred items are shown', async () => {
  mockListItem.mockReturnValue([chatConflict]);
  mockListStore.mockResolvedValue([]);
  mockListReceipts.mockResolvedValue([]);
  let deferred: Array<{ key: string; deferredAt: number }> = [];
  const key = `item:chat:${chatConflict.id}`;
  mockListDeferred.mockImplementation(async () => deferred);
  mockDefer.mockImplementation(async (entry: string, now = 7000) => { deferred = [{ key: entry, deferredAt: now }]; });
  mockUndefer.mockImplementation(async (entry: string) => { deferred = deferred.filter((item) => item.key !== entry); });
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId(`conflict-item-chat-${chatConflict.id}`)).toBeTruthy());

  fireEvent.press(view.getByTestId(`conflict-defer-${chatConflict.id}`));
  await waitFor(() => expect(view.queryByTestId(`conflict-item-chat-${chatConflict.id}`)).toBeNull());
  expect(mockDefer).toHaveBeenCalledWith(key, undefined);
  expect(view.getByTestId('sync-deferred-count').props.children).toContain('1 conflict is deferred');
  expect(view.getByTestId('sync-conflict-all-deferred')).toBeTruthy();

  fireEvent.press(view.getByTestId('sync-toggle-deferred'));
  await waitFor(() => expect(view.getByTestId(`conflict-item-chat-${chatConflict.id}`)).toBeTruthy());
  fireEvent.press(view.getByTestId('sync-clear-deferred'));
  await waitFor(() => expect(view.queryByTestId('sync-deferred-count')).toBeNull());
  expect(mockUndefer).toHaveBeenCalledWith(key);
});

it('compares, restores and dismisses replaced app data, asking before each change', async () => {
  mockListItem.mockReturnValue([]);
  mockListStore.mockResolvedValue([journal]);
  mockListReceipts.mockResolvedValue([]);
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const view = render(<SyncConflictScreen />);
  await waitFor(() => expect(view.getByTestId('store-comparison')).toBeTruthy());
  expect(view.getByText('Earlier version kept')).toBeTruthy();
  expect(view.getByText('Version now on this phone')).toBeTruthy();
  expect(view.getByTestId('store-versions-left-text').props.children).toContain('mine');
  expect(view.getByTestId('store-versions-right-text').props.children).toContain('theirs');
  expect(String(view.getByTestId('store-diff-line-0').props.children)).toContain('-   "text": "mine"');

  fireEvent.press(view.getByTestId(`store-conflict-restore-${journal.id}`));
  expect(alert).toHaveBeenCalledWith('Put this version back?', expect.any(String), expect.any(Array));
  expect(mockRestore).not.toHaveBeenCalled();
  await pressAlert(alert, 'Put back');
  expect(mockRestore).toHaveBeenCalledWith(journal.id);

  fireEvent.press(view.getByTestId(`store-conflict-dismiss-${journal.id}`));
  expect(alert).toHaveBeenLastCalledWith('Dismiss this replaced version?', expect.stringContaining('kept copy of Journal'), expect.any(Array));
  expect(mockDismiss).not.toHaveBeenCalled();
  await pressAlert(alert, 'Dismiss');
  expect(mockDismiss).toHaveBeenCalledWith(journal.id);
});
