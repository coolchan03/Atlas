/**
 * A project's own files in the library: the files saved from the project's chats, and the project's documents (what its
 * chats read). Isolation rules:
 * - A protected project's files show only inside that project, and only while it is unlocked. "All files" never lists them.
 * - A project's documents are listed and opened through the project's own document store and screens (rag.db, or the
 *   encrypted vault for a protected project, behind its PIN gate), so nothing is copied out of the project.
 */
import type { Artifact } from './model';
import { isTextDocument } from '../services/rag/textDocument';

interface ProjectLike { id: string; name: string; kind?: string; pinVerifier?: string; githubFolder?: boolean }

function projectStore(): { getState: () => { projects: ProjectLike[] } } {
  return require('../stores/projectStore').useProjectStore;
}

export function projectById(projectId: string): ProjectLike | undefined {
  return projectStore().getState().projects.find((p) => p.id === projectId);
}

export const isProtectedProject = (projectId: string): boolean => !!projectById(projectId)?.pinVerifier;

/** True when the project is protected and not unlocked right now. */
export function isProjectLocked(projectId: string): boolean {
  if (!isProtectedProject(projectId)) return false;
  const { protectedVault } = require('../stores/protectedProjectVault');
  return !protectedVault.isOpen(projectId);
}

/** Files for "All files": everything except files from protected projects, which show only inside their project. */
export function visibleInAllFiles(artifacts: Artifact[]): Artifact[] {
  return artifacts.filter((a) => !a.source?.projectId || !isProtectedProject(a.source.projectId));
}

/** Files saved from the project's own chats. Empty while a protected project is locked. */
export function filesInProject(artifacts: Artifact[], projectId: string): Artifact[] {
  if (isProjectLocked(projectId)) return [];
  return artifacts.filter((a) => a.source?.projectId === projectId);
}

export interface ProjectDoc { id: number; name: string; path: string; size: number }

/** The project's documents, newest first. Empty while a protected project is locked. */
export async function loadProjectDocs(projectId: string): Promise<ProjectDoc[]> {
  if (isProjectLocked(projectId)) return [];
  const { ragService } = require('../services/rag');
  const docs: Array<{ id: number; name: string; path?: string; size?: number }> = await ragService.getDocumentsByProject(projectId);
  return docs.map((d) => ({ id: d.id, name: d.name, path: d.path ?? '', size: d.size ?? 0 }));
}

/** Where a project document opens: the project's own document screen for text (edit) or the vault (read), else the file preview. */
export function projectDocRoute(projectId: string, doc: ProjectDoc): { screen: 'ProjectDocument' | 'DocumentPreview'; params: Record<string, unknown> } {
  if (doc.id < 0 || isTextDocument(doc)) {
    return { screen: 'ProjectDocument', params: { projectId, docId: doc.id, name: doc.name, readOnly: doc.id < 0 && !doc.path.startsWith('atlas-note:') } };
  }
  return { screen: 'DocumentPreview', params: { filePath: doc.path, fileName: doc.name, fileSize: doc.size } };
}
