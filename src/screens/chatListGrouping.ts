import type { Conversation } from '../types';

export type ChatListRow =
  | { kind: 'chat'; id: string; conversation: Conversation; updatedAt: string; nested: boolean; pinned: boolean }
  | { kind: 'folder'; id: string; projectId: string; name: string; count: number; updatedAt: string; locked: boolean; pinned: boolean; projectKind?: string };

type ChatProject = { id: string; name: string; kind?: string; pinVerifier?: string | null; isPinned?: boolean };

const chatTime = (updatedAt: string): number => {
  const parsed = Date.parse(updatedAt);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Pinned chats first, then the newest edit. Malformed dates count as oldest instead of making the sort unstable. */
const byPinnedThenNewest = (a: Conversation, b: Conversation): number =>
  Number(!!b.isPinned) - Number(!!a.isPinned) || chatTime(b.updatedAt) - chatTime(a.updatedAt);

const newestChat = (children: Conversation[]): Conversation => children.reduce((best, chat) =>
  (chatTime(chat.updatedAt) > chatTime(best.updatedAt) ? chat : best), children[0]);

export function buildChatListRows(
  visibleChats: Conversation[], projects: ChatProject[], expanded: ReadonlySet<string>,
): ChatListRow[] {
  const byId = new Map(projects.map(p => [p.id, p]));
  const grouped = new Map<string, Conversation[]>();
  const top: ChatListRow[] = [];
  for (const conversation of visibleChats) {
    const projectId = conversation.projectId;
    if (projectId && byId.has(projectId)) {
      const children = grouped.get(projectId) ?? [];
      children.push(conversation);
      grouped.set(projectId, children);
    } else {
      top.push({ kind: 'chat', id: conversation.id, conversation,
        updatedAt: conversation.updatedAt, nested: false, pinned: !!conversation.isPinned });
    }
  }
  for (const [projectId, children] of grouped) {
    children.sort(byPinnedThenNewest);
    const project = byId.get(projectId)!;
    top.push({
      kind: 'folder', id: `project:${  projectId}`, projectId,
      name: project.pinVerifier ? 'Locked project' : project.name,
      count: children.length,
      // A pinned old chat must not make the folder look older than its newest chat.
      updatedAt: newestChat(children).updatedAt,
      locked: Boolean(project.pinVerifier), pinned: Boolean(project.isPinned) || children.some(chat => !!chat.isPinned),
      projectKind: project.kind,
    });
  }
  top.sort((a, b) => Number(b.pinned) - Number(a.pinned) || chatTime(b.updatedAt) - chatTime(a.updatedAt));
  const rows: ChatListRow[] = [];
  for (const row of top) {
    rows.push(row);
    if (row.kind === 'folder' && expanded.has(row.projectId) && !row.locked) {
      for (const chat of [...(grouped.get(row.projectId) ?? [])].sort(byPinnedThenNewest)) {
        rows.push({ kind: 'chat', id: chat.id, conversation: chat,
          updatedAt: chat.updatedAt, nested: true, pinned: !!chat.isPinned });
      }
    }
  }
  return rows;
}
