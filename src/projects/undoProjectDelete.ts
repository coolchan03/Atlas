/**
 * Deleting a project takes effect at once, then waits a few seconds for an Undo. The project's knowledge-base documents are
 * only removed when the wait is over, so Undo brings back everything the project had. Undo puts back the project, the folders
 * that were inside it, and the chats that were filed in it.
 */
import { useProjectStore } from '../stores/projectStore';
import { useChatStore } from '../stores/chatStore';
import { ragService } from '../services/rag';
import logger from '../utils/logger';
import type { Project } from '../types';

export const PROJECT_UNDO_MS = 15000; // long enough to read the message and tap Undo

interface Pending { project: Project; childIds: string[]; chatIds: string[]; timer: ReturnType<typeof setTimeout> }
let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** The name of the project that can still be brought back, if any. */
export const undoableProjectName = (): string | null => pending?.project.name ?? null;
export const subscribeProjectUndo = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

/** Ends the wait for the project now: its documents go for good. */
function finishProject(): void {
  if (!pending) return;
  clearTimeout(pending.timer);
  const { project } = pending;
  pending = null;
  // The Undo window has ended: remove the project's records that live outside the project object as well as its documents.
  require('./projectCleanup').cleanupProjectRecords(project.id);
  ragService.deleteProjectDocuments(project.id).catch((err) => logger.error(`Failed to delete RAG documents for project ${project.id}`, err));
  emit();
}

/** Deletes a project, keeping it recoverable for a few seconds. Throws, as the store does, when the project is protected and locked. */
export function deleteProjectWithUndo(projectId: string): void {
  const projects = useProjectStore.getState();
  const project = projects.getProject(projectId);
  if (!project) return;
  const childIds = projects.projects.filter((p) => p.parentId === projectId).map((p) => p.id);
  const chatIds = useChatStore.getState().conversations.filter((c) => c.projectId === projectId).map((c) => c.id);
  // Delete first: a protected project that is locked throws here, and the deletion waiting for Undo stays recoverable.
  projects.deleteProject(projectId, { keepDocuments: true });
  // A previous deletion can no longer be undone once the new deletion has started.
  finishProject();
  pending = { project, childIds, chatIds, timer: setTimeout(finishProject, PROJECT_UNDO_MS) };
  emit();
}

/** Puts back the project deleted most recently, its folders and its chats. */
export function undoDeleteProject(): void {
  if (!pending) return;
  clearTimeout(pending.timer);
  const { project, childIds, chatIds } = pending;
  pending = null;
  useProjectStore.getState().restoreProject(project, childIds);
  const chats = useChatStore.getState();
  for (const id of chatIds) chats.setConversationProject(id, project.id);
  emit();
}

/** For tests and for app shutdown: ends the wait for a pending project delete now, so its documents go for good. */
export const settleProjectDelete = (): void => finishProject();
