import type { Conversation, Project } from '../types';
import { isPublicPinSource } from '../pins/privacy';

export interface PinnedItem { kind: 'pin' | 'artifact'; id: string; title: string; detail: string; conversationId: string | null; at: number }

interface PinLike { id: string; text: string; conversationId: string | null; conversationTitle: string; pinnedAt: number }
interface ArtifactLike { id: string; title: string; source?: { conversationId: string; projectId?: string }; revisions: { createdAt: number }[] }

export const MAX_PROJECT_PINNED = 12;

/**
 * Pins and artifacts that came from this project's chats, read where they are kept, so nothing is copied into the project. A chat
 * that has moved to another project, or has become private or locked, drops out. Newest first.
 */
export function projectPinnedItems(projectId: string, kept: { pins: PinLike[]; artifacts: ArtifactLike[] }, scope: { conversations: Conversation[]; projects: Project[] }): PinnedItem[] {
  const { pins, artifacts } = kept;
  const inProject = (conversationId: string | null | undefined) => {
    if (!conversationId) return false;
    const chat = scope.conversations.find((c) => c.id === conversationId);
    return chat?.projectId === projectId && isPublicPinSource(conversationId, scope);
  };
  const items: PinnedItem[] = [
    ...pins.filter((p) => inProject(p.conversationId)).map((p) => ({ kind: 'pin' as const, id: p.id, title: p.text.replace(/\s+/g, ' ').trim().slice(0, 120), detail: p.conversationTitle, conversationId: p.conversationId, at: p.pinnedAt })),
    ...artifacts.filter((a) => inProject(a.source?.conversationId)).map((a) => ({ kind: 'artifact' as const, id: a.id, title: a.title, detail: `${a.revisions.length} ${a.revisions.length === 1 ? 'version' : 'versions'}`, conversationId: a.source?.conversationId ?? null, at: a.revisions[a.revisions.length - 1]?.createdAt ?? 0 })),
  ];
  return items.sort((a, b) => b.at - a.at).slice(0, MAX_PROJECT_PINNED);
}
