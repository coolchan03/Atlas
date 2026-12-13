/** Reads an unfinished coding project and starts a coding chat that carries on from where it stopped. */
import * as DT from '../atlasTools/deviceTools';
import { useChatStore } from '../stores/chatStore';
import { useAppStore } from '../stores/appStore';
import type { Conversation } from '../types';
import { loadCodingMemory } from './codingMemory';
import { readRepoFiles } from './repoFiles';
import { buildRepoMap } from './repoMap';
import { buildResumeBrief, findTodos } from './resumeBrief';

/** The brief for a project, built from its folder and notes. Never throws: an unreadable folder gives a brief that says there are no files. */
export async function resumeBriefFor(projectId: string, projectName: string): Promise<string> {
  let files: Awaited<ReturnType<typeof readRepoFiles>> = [];
  try { files = await readRepoFiles(await DT.workspaceDir()); } catch { files = []; }
  const readText = async (path: string) => {
    const text = await DT.readFile(path);
    return text.startsWith('File not found') ? null : text;
  };
  let notes = '';
  try { notes = await loadCodingMemory(projectId, readText); } catch { notes = ''; }
  return buildResumeBrief({ projectName, fileMap: buildRepoMap(files), notes, todos: findTodos(files), fileCount: files.length });
}

/**
 * Starts a coding chat in the project, with the resume brief as its first message. Returns the new chat's id and the brief, or null when
 * there is no model to start it with. The chat is not sent on its own: the first message is added for the person to see and send.
 */
export async function resumeCodingProject(projectId: string, projectName: string): Promise<{ conversationId: string; brief: string } | null> {
  const modelId = useAppStore.getState().activeModelId;
  if (!modelId) return null;
  const brief = await resumeBriefFor(projectId, projectName);
  const chats = useChatStore.getState();
  const conversationId = chats.createConversation(modelId, `Resume: ${projectName}`, projectId, false, 'coding');
  chats.setActiveConversation(conversationId);
  return { conversationId, brief };
}

/** The project of the coding chat touched most recently, so Home can offer to carry on with it. Null when no coding chat has a project. */
export function lastCodingProject(conversations: Conversation[], projects: { id: string; name: string }[]): { id: string; name: string } | null {
  const chats = conversations
    .filter((c) => c.kind === 'coding' && c.projectId && !c.isPrivate && !c.isArchived)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  for (const chat of chats) {
    const project = projects.find((p) => p.id === chat.projectId);
    if (project) return project;
  }
  return null;
}

/** Starts the resume chat and opens it, with the brief ready in the message box. Returns what to tell the person. */
export async function openResumedCoding(projectId: string, projectName: string): Promise<string> {
  const started = await resumeCodingProject(projectId, projectName);
  if (!started) return 'Pick a model first, then resume the work.';
  const { navigationRef } = require('../utils/navigationRef') as typeof import('../utils/navigationRef');
  if (navigationRef.isReady()) navigationRef.navigate('Chat', { conversationId: started.conversationId, starter: started.brief });
  return `Opened a coding chat for "${projectName}". Read the message in the box, then send it.`;
}
