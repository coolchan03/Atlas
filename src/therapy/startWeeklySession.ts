/**
 * Starts this week's counselling session: a counselor chat that opens with the weekly prompt, built from the issues and the notes of the
 * earlier therapy chats. Returns the chat id and the prompt, or null when the counselor agent is not on this phone.
 */
import { startChatFromRole } from '../chats/startFromRole';
import { useChatStore } from '../stores/chatStore';
import { useTherapyStore } from '../stores/therapyStore';
import { useProjectStore } from '../stores/projectStore';
import { buildWeeklyPrompt } from '../services/therapy/therapyMemory';

export const COUNSELOR_ID = 'counselor';

/** The project of the kind Therapy that weekly sessions belong to, or undefined when there is none. Therapy stays inside it. */
export const therapyProject = () => useProjectStore.getState().projects.find((p) => p.kind === 'therapy');

export function startWeeklySession(): { conversationId: string; starter: string } | null {
  const project = therapyProject();
  if (!project) return null;
  const summaries = useChatStore.getState().conversations
    .filter(c => c.agentId === COUNSELOR_ID && c.compactionSummary)
    .map(c => c.compactionSummary as string);
  const starter = buildWeeklyPrompt(useTherapyStore.getState().issues, summaries);
  const conversationId = startChatFromRole(COUNSELOR_ID);
  if (!conversationId) return null;
  useChatStore.getState().setConversationProject(conversationId, project.id);
  useTherapyStore.getState().markStarted();
  return { conversationId, starter };
}
