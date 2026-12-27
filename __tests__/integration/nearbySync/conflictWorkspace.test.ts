/**
 * Conflict workspace integration: a two-peer conflict gets provenance labels, can be merged only when safe, saves a
 * resolution marker and a receipt, and deferred conflicts stay on this device until reviewed.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mergeConversations } from '../../../src/services/nearbySync/merge';
import { findItemConflicts, listItemConflicts, resolveItemConflict, listStoreConflicts } from '../../../src/services/nearbySync/conflicts';
import { compareItemConflict, conflictChoiceInfo } from '../../../src/services/nearbySync/conflictDetails';
import { resolveItemConflictMerged } from '../../../src/services/nearbySync/conflictWorkspace';
import { listResolutionReceipts } from '../../../src/services/nearbySync/conflictReceipts';
import { dropSuperseded, readResolutionLedger } from '../../../src/services/nearbySync/conflictResolutions';
import {
  clearDeferredConflicts, deferConflict, itemConflictKey, listDeferredConflicts, undeferConflict,
} from '../../../src/services/nearbySync/conflictDefer';
import { keepConflictCopy } from '../../../src/services/nearbySync/conflictCopies';
import type { Message } from '../../../src/types';
import { useChatStore } from '../../../src/stores/chatStore';
import { useProjectStore } from '../../../src/stores/projectStore';
import { useAgentStore } from '../../../src/stores/agentStore';

const T0 = '2026-01-01T00:00:00.000Z';
const T_RESOLVE = Date.parse('2026-03-01T12:00:00.000Z');
const append = (id: string, content: string, timestamp: number) => ({ id, role: 'user' as const, content, timestamp });
const chat = (messages: Message[], updatedAt: string) => ({
  id: 'chat-1', title: 'Trip', modelId: 'm', messages, createdAt: T0, updatedAt,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  useChatStore.setState({ conversations: [] });
  useProjectStore.setState({ projects: [] });
  useAgentStore.setState({ agents: [] });
});

it('merges an append-only conflict from two phones, records a receipt and marker, and clears the conflict', async () => {
  const local = chat([append('m1', 'base', 1), append('m2', 'from phone A', 10)], '2026-01-02T00:00:00.000Z');
  const remote = chat([append('m1', 'base', 1), append('m3', 'from phone B', 20)], '2026-01-03T00:00:00.000Z');
  const merged = mergeConversations([local], [remote], { isOpen: () => true, origin: { localDevice: 'Phone A', remoteDevice: 'Phone B', at: T_RESOLVE - 1000 } });
  expect(merged.conflicts).toBe(1);
  useChatStore.setState({ conversations: merged.items as never });

  const conflict = listItemConflicts().find((entry) => entry.kind === 'chat')!;
  expect(conflictChoiceInfo(conflict)).toMatchObject({ known: true, localChoice: 'fork', remoteChoice: 'original' });
  const view = compareItemConflict(conflict, T_RESOLVE);
  expect(view).toMatchObject({ canMerge: true, affectedType: 'Chat' });
  expect(view.original?.device).toBe('Phone B');
  expect(view.copy?.device).toBe('Phone A');

  const result = await resolveItemConflictMerged('chat', conflict.id, T_RESOLVE);
  expect(result.changed).toBe(true);
  expect(result.receipt?.summary).toBe('Merged both versions of "Trip".');
  expect(result.receipt?.choice).toBe('merge');
  const stored = useChatStore.getState().conversations;
  expect(stored).toHaveLength(1);
  expect(stored[0].id).toBe('chat-1');
  expect(stored[0].title).toBe('Trip');
  expect(stored[0].messages.map((m) => m.content)).toEqual(['base', 'from phone A', 'from phone B']);
  expect(stored[0].updatedAt).toBe(new Date(T_RESOLVE).toISOString());
  expect(stored[0].syncConflictOrigin).toBeUndefined();
  expect(listItemConflicts()).toEqual([]);
  expect((await listResolutionReceipts())[0]).toMatchObject({ choice: 'merge', count: 1 });
  expect((await readResolutionLedger()).conversations['chat-1']).toBe(T_RESOLVE);
});

it('refuses to merge a project conflict that cannot be merged safely and keeps both versions', async () => {
  useProjectStore.setState({ projects: [
    { id: 'p1', name: 'Home', description: 'Mine', systemPrompt: '', createdAt: T0, updatedAt: '2026-01-02T00:00:00.000Z' },
    { id: 'p1-peer-abcdef012345', name: 'Home (sync conflict)', description: 'Theirs', systemPrompt: '', createdAt: T0, updatedAt: '2026-01-03T00:00:00.000Z' },
  ] as never });
  const conflict = listItemConflicts().find((entry) => entry.kind === 'project')!;
  const result = await resolveItemConflictMerged('project', conflict.id, T_RESOLVE);
  expect(result.changed).toBe(false);
  expect(result.reason).toMatch(/no shared base/);
  expect(useProjectStore.getState().projects).toHaveLength(2);
  expect(await listResolutionReceipts()).toEqual([]);
});

it('keeps a resolved conflict from coming back with the other phone after a merge', async () => {
  const local = chat([append('m1', 'base', 1), append('m2', 'from A', 10)], '2026-01-02T00:00:00.000Z');
  const remote = chat([append('m1', 'base', 1), append('m3', 'from B', 20)], '2026-01-03T00:00:00.000Z');
  const first = mergeConversations([local], [remote], { isOpen: () => true, origin: { localDevice: 'Phone A', remoteDevice: 'Phone B', at: T_RESOLVE - 1000 } });
  useChatStore.setState({ conversations: first.items as never });
  const conflict = findItemConflicts(first.items, 'chat')[0];
  await resolveItemConflictMerged('chat', conflict.id, T_RESOLVE);
  const chosen = useChatStore.getState().conversations;
  // Phone B still holds its older revision; the resolution marker makes it drop that copy and accept the merged one.
  const ledger = await readResolutionLedger();
  expect(ledger.conversations['chat-1']).toBe(T_RESOLVE);
  const keptOnPhoneB = dropSuperseded([remote], ledger.conversations);
  expect(keptOnPhoneB).toEqual([]);
  const again = mergeConversations(keptOnPhoneB, chosen, () => true);
  expect(again.items).toHaveLength(1);
  expect(again.items[0].messages.map((m) => m.content)).toEqual(['base', 'from A', 'from B']);
  expect(findItemConflicts(again.items, 'chat')).toEqual([]);
});

it('defers conflicts on this device until reviewed, then brings them back', async () => {
  await clearDeferredConflicts();
  const key = itemConflictKey('chat', 'chat-1-peer-abcdef012345');
  await deferConflict(key, 5000);
  await deferConflict(key, 6000);
  expect(await listDeferredConflicts()).toEqual([{ key, deferredAt: 6000 }]);
  await undeferConflict(key);
  expect(await listDeferredConflicts()).toEqual([]);
  await deferConflict('not a valid key', 7000);
  expect(await listDeferredConflicts()).toEqual([]);
  await deferConflict('store:atlas-journal@1', 8000);
  expect((await listDeferredConflicts()).map((entry) => entry.key)).toEqual(['store:atlas-journal@1']);
  await AsyncStorage.setItem('atlas-sync-conflict-deferred-v1', 'broken json');
  expect(await listDeferredConflicts()).toEqual([]);
});

it('still supports keeping a version and listing replaced stores beside the merged flow', async () => {
  const local = chat([append('m1', 'base', 1), append('m2', 'local', 2)], '2026-01-02T00:00:00.000Z');
  const remote = chat([append('m1', 'base', 1), append('m2', 'remote', 3)], '2026-01-03T00:00:00.000Z');
  useChatStore.setState({ conversations: mergeConversations([local], [remote], () => true).items as never });
  const conflict = findItemConflicts(useChatStore.getState().conversations, 'chat')[0];
  expect(resolveItemConflict('chat', conflict.id, { choice: 'fork', now: T_RESOLVE })).toBe(true);
  expect(useChatStore.getState().conversations[0].messages[1].content).toBe('local');
  await keepConflictCopy('atlas-journal', '{"state":{}}', T_RESOLVE - 1000);
  expect((await listStoreConflicts()).map((entry) => entry.name)).toEqual(['Journal']);
});
