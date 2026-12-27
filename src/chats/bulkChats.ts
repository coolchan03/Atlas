/**
 * Applies one action to several chats at once. The store actions are passed in, so the same rule runs for every chat
 * and the screen only chooses which action. Deleting is confirmed by the screen before this is called.
 */
export type BulkChatAction = 'archive' | 'unarchive' | 'delete' | 'move';

export interface BulkChatApi {
  archive: (id: string, archived: boolean) => void;
  remove: (id: string) => void;
  moveToProject: (id: string, projectId: string | null) => void;
}

export interface BulkChatRequest {
  action: BulkChatAction;
  ids: string[];
  projectId?: string | null;
}

/** Chat ids for a bulk action: the picked chats plus every chat inside the picked project folders. */
export function bulkChatIds(
  picked: Iterable<string>,
  pickedProjects: Iterable<string>,
  chats: ReadonlyArray<{ id: string; projectId?: string | null }>,
): string[] {
  const projects = new Set(pickedProjects);
  const ids = new Set(picked);
  if (projects.size) for (const chat of chats) if (chat.projectId && projects.has(chat.projectId)) ids.add(chat.id);
  return [...ids];
}

export function applyBulkChatAction({ action, ids, projectId = null }: BulkChatRequest, api: BulkChatApi): number {
  const unique = [...new Set(ids)];
  for (const id of unique) {
    if (action === 'archive') api.archive(id, true);
    else if (action === 'unarchive') api.archive(id, false);
    else if (action === 'delete') api.remove(id);
    else api.moveToProject(id, projectId);
  }
  return unique.length;
}
