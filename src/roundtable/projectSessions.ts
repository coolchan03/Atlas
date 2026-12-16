import { ragService, retrievalService } from '../services/rag';
import { isProtectedProjectUnlocked } from '../stores/protectionState';
import { useProjectStore } from '../stores/projectStore';
import type { Project } from '../types';
import type { Session } from './engine';

const MAX_PROJECT_ROUNDTABLES = 8;

/** Keep Business sessions with their project metadata, which is encrypted when the project is PIN-protected. */
export function saveProjectRoundtable(session: Session): void {
  const projectId = session.projectId;
  if (!projectId) throw new Error('This Roundtable is not attached to a project.');
  const project = useProjectStore.getState().getProject(projectId);
  if (!project || project.kind !== 'business') throw new Error('Business Roundtables need an existing Business project.');
  if (project.pinVerifier && !isProtectedProjectUnlocked(projectId)) throw new Error('Unlock this project before saving its Roundtable.');
  const sessions = project.businessRoundtables ?? [];
  const saved = session.status === 'running' ? { ...session, status: 'stopped' as const } : session;
  useProjectStore.getState().updateProject(projectId, {
    businessRoundtables: [saved, ...sessions.filter((item) => item.id !== session.id)].slice(0, MAX_PROJECT_ROUNDTABLES),
  });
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

export const projectRoundtables = (project?: Project): Session[] => project?.businessRoundtables ?? [];
