/**
 * Applies a safe merge to one kept sync conflict: the merged record replaces the item in place, the conflict copy
 * goes away with its origin note, and sync gets a resolution marker plus a plain receipt.
 */
import { useChatStore } from '../../stores/chatStore';
import { useProjectStore } from '../../stores/projectStore';
import { useAgentStore } from '../../stores/agentStore';
import type { Conversation, Project } from '../../types';
import type { Agent } from '../../agents/agentTypes';
import { listItemConflicts, type ConflictKind } from './conflicts';
import { readConflictPair, mergeConflictRecords, type ConflictRecord } from './conflictDetails';
import { recordResolutionMarkers } from './conflictResolutions';
import { recordResolutionReceipt, type ResolutionReceipt } from './conflictReceipts';

const SYNC_KIND: Record<ConflictKind, 'conversations' | 'projects' | 'agents'> = {
  chat: 'conversations', project: 'projects', agent: 'agents',
};

export interface MergeResolutionResult { changed: boolean; receipt?: ResolutionReceipt; reason?: string }

function replaceMerged(kind: ConflictKind, forkId: string, merged: ConflictRecord): void {
  if (kind === 'chat') {
    const items = useChatStore.getState().conversations;
    const next = items.filter((item) => item.id !== forkId).map((item) => (item.id === merged.id ? (merged as unknown as Conversation) : item));
    useChatStore.setState({ conversations: next });
    return;
  }
  if (kind === 'project') {
    const items = useProjectStore.getState().projects;
    useProjectStore.setState({ projects: items.filter((item) => item.id !== forkId).map((item) => (item.id === merged.id ? (merged as unknown as Project) : item)) });
    return;
  }
  const items = useAgentStore.getState().agents;
  useAgentStore.setState({ agents: items.filter((item) => item.id !== forkId).map((item) => (item.id === merged.id ? (merged as unknown as Agent) : item)) });
}

/** Merges one kept conflict when both versions only appended (or match), never when an edit could be lost. */
export async function resolveItemConflictMerged(
  kind: ConflictKind, forkId: string, now = Date.now(),
): Promise<MergeResolutionResult> {
  const conflict = listItemConflicts().find((entry) => entry.kind === kind && entry.id === forkId);
  if (!conflict) return { changed: false, reason: 'This conflict is no longer here.' };
  const { original, copy } = readConflictPair(kind, forkId);
  const outcome = mergeConflictRecords(kind, { original, copy, now });
  if (!outcome.ok || !outcome.merged) {
    return { changed: false, reason: outcome.reason ?? 'These versions cannot be merged safely. Keep one version or keep both.' };
  }
  replaceMerged(kind, forkId, outcome.merged);
  await recordResolutionMarkers([{ kind: SYNC_KIND[kind], id: conflict.originalId, at: now }]);
  const receipt = await recordResolutionReceipt({ kind, targetId: forkId, label: conflict.label, choice: 'merge', now });
  return { changed: true, receipt };
}
