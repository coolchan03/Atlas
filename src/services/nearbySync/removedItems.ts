/**
 * Chats, projects and agents deleted on the other phone go to Recently deleted here, so a sync never removes them for good.
 * Kept apart from index.ts, which is already at the file-length limit.
 */
import { removedByTombstones } from './tombstones';
import type { Tombstones } from './tombstones';

export function keepRemovedItems(deleted: Tombstones): void {
  const { useTrash } = require('../../trash/trash');
  const { useChatStore } = require('../../stores/chatStore');
  const { useProjectStore } = require('../../stores/projectStore');
  const { useAgentStore } = require('../../stores/agentStore');
  const keep = (kind: 'chat' | 'project' | 'agent', items: Array<{ id: string; name?: string; title?: string }>) => {
    for (const item of items) {
      useTrash.getState().add({ kind, originalId: item.id, title: item.title || item.name || 'Item', payload: item });
    }
  };
  keep('chat', removedByTombstones(useChatStore.getState().conversations, deleted.conversations));
  keep('project', removedByTombstones(useProjectStore.getState().projects, deleted.projects));
  keep('agent', removedByTombstones(useAgentStore.getState().agents, deleted.agents));
}
