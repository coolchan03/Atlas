import { ragService, retrievalService } from '../services/rag';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { useProjectStore } from '../stores/projectStore';
import type { Project } from '../types';
import type { Session } from './engine';
import {
  PROJECT_ROUNDTABLE_ACTIVE_LIMIT, archiveSessionAt, combineProjectSessions, deleteSessionAt, restoreSessionAt,
  saveSessionAt, splitProjectSessions, type RoundtableLibrary,
} from './retention';

function unlockedProject(projectId: string, message: string): Project {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || project.kind !== 'business') throw new Error('Business Roundtables need an existing Business project.');
  if (project.pinVerifier && !isProtectedProjectUnlocked(projectId)) throw new Error(message);
  return project;
}

function updateProjectLibrary(projectId: string, change: (library: RoundtableLibrary) => RoundtableLibrary): void {
  const project = unlockedProject(projectId, 'Unlock this project before changing its Roundtables.');
  const next = change(splitProjectSessions(project.businessRoundtables));
  useProjectStore.getState().updateProject(projectId, { businessRoundtables: combineProjectSessions(next) });
}

/** Keep Business sessions with their project metadata, which is encrypted when the project is PIN-protected. */
export function saveProjectRoundtable(session: Session): void {
  const projectId = session.projectId;
  if (!projectId) throw new Error('This Roundtable is not attached to a project.');
  const message = 'Unlock this project before saving its Roundtable.';
  const project = unlockedProject(projectId, message);
  const library = saveSessionAt(splitProjectSessions(project.businessRoundtables), session, { limit: PROJECT_ROUNDTABLE_ACTIVE_LIMIT });
  useProjectStore.getState().updateProject(projectId, { businessRoundtables: combineProjectSessions(library) });
}

export function archiveProjectRoundtable(projectId: string, id: string): void {
  updateProjectLibrary(projectId, (library) => archiveSessionAt(library, id));
}

export function restoreProjectRoundtable(projectId: string, id: string): void {
  updateProjectLibrary(projectId, (library) => restoreSessionAt(library, id, { limit: PROJECT_ROUNDTABLE_ACTIVE_LIMIT }));
}

export function deleteProjectRoundtable(projectId: string, id: string): void {
  updateProjectLibrary(projectId, (library) => deleteSessionAt(library, id));
}

/** Retrieve only relevant project passages, using the same injection-filtered formatter as project chats. */
export async function addProjectContext(session: Session, projectId: string): Promise<Session> {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || project.kind !== 'business') throw new Error('Choose an existing Business project for this Roundtable.');
  if (project.pinVerifier && !isProtectedProjectUnlocked(projectId)) throw new Error('Unlock this project before using its documents.');
  const result = await ragService.searchProject(projectId, session.topic, { contextLength: 1800, topK: 5 });
  const projectSources = retrievalService.formatForPrompt(result);
  return {
    ...session,
    projectId,
    notes: [session.notes.trim(), projectSources].filter(Boolean).join('\n\n'),
  };
}

/** Save the completed CEO decision into the shared project knowledge base, after the person confirms the preview. */
export async function saveRoundtableDecision(projectId: string, session: Session): Promise<number> {
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || project.kind !== 'business' || session.projectId !== projectId || session.formatId !== 'business-team') {
    throw new Error('This is not a Business Roundtable for the selected project.');
  }
  if (project.pinVerifier && !isProtectedProjectUnlocked(projectId)) throw new Error('Unlock this project before saving its decision.');
  if (session.status !== 'done') throw new Error('Finish the Roundtable before saving its decision.');
  const decision = roundtableDecisionText(session);
  if (!decision) throw new Error('The CEO has not written a decision summary yet.');
  const date = new Date(session.createdAt).toISOString().slice(0, 10);
  const text = `## ${session.topic.trim()} — ${date}\n\n${decision}`;
  return ragService.saveProjectNote({ projectId, name: 'Business decisions.md', text, mode: 'append' });
}

export function roundtableDecisionText(session: Session): string | undefined {
  return [...session.turns].reverse().find((turn) => turn.role === 'ceo' && !turn.hidden)?.text?.trim() || undefined;
}

/** Active project roundtables, newest first. Archived ones stay with the project and are listed separately. */
export const projectRoundtables = (project?: Project): Session[] => splitProjectSessions(project?.businessRoundtables).sessions;

export const archivedProjectRoundtables = (project?: Project): Session[] => splitProjectSessions(project?.businessRoundtables).archived;
