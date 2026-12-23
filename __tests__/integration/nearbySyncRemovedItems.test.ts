/** A sync deletion on the other phone moves the local item to Recently deleted and says what it moved. */
import { keepRemovedItems } from '../../src/services/nearbySync/removedItems';
import { useTrash } from '../../src/trash/trash';
import { useChatStore } from '../../src/stores/chatStore';
import { useProjectStore } from '../../src/stores/projectStore';
import { useAgentStore } from '../../src/stores/agentStore';

it('moves chats, projects and agents removed by the other phone to Recently deleted and returns a note', () => {
  const old = '2026-12-01T00:00:00Z';
  const at = Date.parse('2026-12-10T00:00:00Z');
  useTrash.setState({ items: [] });
  useChatStore.setState({ conversations: [{ id: 'c1', title: 'Lease notes', updatedAt: old, messages: [] }] } as any);
  useProjectStore.setState({ projects: [{ id: 'p1', name: 'Night Ferry', updatedAt: old }] } as any);
  useAgentStore.setState({ agents: [{ id: 'a1', name: 'Editor', updatedAt: old }] } as any);

  const note = keepRemovedItems({
    conversations: { c1: at }, projects: { p1: at }, agents: { a1: at }, recordings: {},
  });
  expect(note).toBe('Moved to Recently deleted: 1 chat (Lease notes), 1 project (Night Ferry), 1 agent (Editor).');
  expect(useTrash.getState().items.map((i) => [i.kind, i.originalId])).toEqual([
    ['agent', 'a1'], ['project', 'p1'], ['chat', 'c1'],
  ]);

  // Syncing again does not add copies or restart the keep period.
  const before = useTrash.getState().items.map((i) => i.deletedAt);
  keepRemovedItems({ conversations: { c1: at }, projects: { p1: at }, agents: { a1: at }, recordings: {} });
  expect(useTrash.getState().items).toHaveLength(3);
  expect(useTrash.getState().items.map((i) => i.deletedAt)).toEqual(before);
});

it('returns nothing when the deletion did not match a local item or was made after a local edit', () => {
  useTrash.setState({ items: [] });
  useChatStore.setState({ conversations: [{ id: 'c2', title: 'Edited later', updatedAt: '2026-12-12T00:00:00Z', messages: [] }] } as any);
  useProjectStore.setState({ projects: [] } as any);
  useAgentStore.setState({ agents: [] } as any);
  const at = Date.parse('2026-12-10T00:00:00Z');
  expect(keepRemovedItems({ conversations: { c2: at, missing: at }, projects: {}, agents: {}, recordings: {} })).toBeUndefined();
  expect(useTrash.getState().items).toHaveLength(0);
});
