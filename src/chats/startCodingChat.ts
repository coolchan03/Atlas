/**
 * Starts a coding chat: a chat of the 'coding' kind. Its messages go to the coding task runner, and the composer has no
 * coding button. Coding tasks run on a project, so the chat is filed under the project named "Coding", which is created the
 * first time it is needed. Returns the new chat's id.
 */
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import { useProjectStore } from '../stores/projectStore';

export const CODING_CHAT_TITLE = 'Coding chat';
export const CODING_PROJECT_NAME = 'Coding';

function codingProjectId(): string {
  const projects = useProjectStore.getState();
  const existing = projects.projects.find(p => p.name === CODING_PROJECT_NAME);
  if (existing) return existing.id;
  return projects.createProject({
    name: CODING_PROJECT_NAME,
    description: 'Coding tasks. Each task is written, checked and run in the sandbox.',
    systemPrompt: '',
    icon: '#10B981',
  }).id;
}

export function startCodingChat(): string {
  const projectId = codingProjectId();
  return useChatStore.getState().createConversation(useAppStore.getState().activeModelId ?? '', CODING_CHAT_TITLE, projectId, false, 'coding');
}
