/** What merging another device's records would change here. Reads the stores, changes nothing. */
import { useAgentStore } from '../../stores/agentStore';
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { mergeAgents, mergeConversations, mergeProjects, type MergeResult, type SyncSnapshot } from './merge';
import { applyTombstones, removedByTombstones, type Tombstones } from './tombstones';

export interface KindPreview { added: number; updated: number; conflicts: number; removed: number }
export interface MergePreview { chats: KindPreview; projects: KindPreview; agents: KindPreview }

type Item = { id: string; updatedAt: string };

function count<T extends Item>(local: T[], remote: T[], options: { deleted: Record<string, number>; merge: (l: T[], r: T[]) => MergeResult<T> }): KindPreview {
  const { deleted, merge } = options;
  const { added, updated, conflicts } = merge(applyTombstones(local, deleted), applyTombstones(remote, deleted));
  return { added, updated, conflicts, removed: removedByTombstones(local, deleted).length };
}

export function previewMerge(remote: SyncSnapshot, deleted: Tombstones): MergePreview {
  return {
    chats: count(useChatStore.getState().conversations, remote.conversations, { deleted: deleted.conversations, merge: mergeConversations }),
    projects: count(useProjectStore.getState().projects, remote.projects, { deleted: deleted.projects, merge: mergeProjects }),
    agents: count(useAgentStore.getState().agents, remote.agents, { deleted: deleted.agents, merge: mergeAgents }),
  };
}

export function describePreview(preview: MergePreview): string {
  const lines = (['chats', 'projects', 'agents'] as const).map((kind) => {
    const { added, updated, conflicts, removed } = preview[kind];
    return `${kind[0].toUpperCase()}${kind.slice(1)}: ${added} new, ${updated} updated, ${conflicts} kept as conflict copies, ${removed} moved to Recently deleted`;
  });
  return lines.join('\n');
}
