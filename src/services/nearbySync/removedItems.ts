/**
 * Chats, projects and agents deleted on the other phone go to Recently deleted here, so a sync never removes them for good.
 * Kept apart from index.ts, which is already at the file-length limit.
 */
import { removedByTombstones } from './tombstones';
import type { Tombstones } from './tombstones';

const LABELS = { chat: ['chat', 'chats'], project: ['project', 'projects'], agent: ['agent', 'agents'] } as const;

/** A short list for the sync screen, such as "Moved to Recently deleted: 1 chat (Lease notes), 1 project (Novel)." */
function removedNote(found: Array<{ kind: 'chat' | 'project' | 'agent'; names: string[] }>): string | undefined {
  const parts = found.filter((g) => g.names.length).map((g) => {
    const [one, many] = LABELS[g.kind];
    const shown = g.names.slice(0, 3).join(', ');
    const rest = g.names.length > 3 ? ` and ${g.names.length - 3} more` : '';
    return `${g.names.length} ${g.names.length === 1 ? one : many} (${shown}${rest})`;
  });
  return parts.length ? `Moved to Recently deleted: ${parts.join(', ')}.` : undefined;
}

/** Moves chats, projects and agents deleted on the other phone to Recently deleted. Returns what to show on the sync screen. */
export function keepRemovedItems(deleted: Tombstones): string | undefined {
  const { useTrash } = require('../../trash/trash');
  const { useChatStore } = require('../../stores/chatStore');
  const { useProjectStore } = require('../../stores/projectStore');
  const { useAgentStore } = require('../../stores/agentStore');
  const kept: Array<{ kind: 'chat' | 'project' | 'agent'; names: string[] }> = [];
  const keep = (kind: 'chat' | 'project' | 'agent', items: Array<{ id: string; name?: string; title?: string }>) => {
    const names: string[] = [];
    for (const item of items) {
      const already = useTrash.getState().items.some((t: { kind: string; originalId: string }) => t.kind === kind && t.originalId === item.id);
      if (!already) useTrash.getState().add({ kind, originalId: item.id, title: item.title || item.name || 'Item', payload: item });
      names.push(item.title || item.name || 'Item');
    }
    kept.push({ kind, names });
  };
  keep('chat', removedByTombstones(useChatStore.getState().conversations, deleted.conversations));
  keep('project', removedByTombstones(useProjectStore.getState().projects, deleted.projects));
  keep('agent', removedByTombstones(useAgentStore.getState().agents, deleted.agents));
  return removedNote(kept);
}
