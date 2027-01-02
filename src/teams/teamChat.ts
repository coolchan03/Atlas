/** A chat with a team: every message is a task the whole team works on, and their answers land in the same chat. */
import { useAppStore } from '../stores/appStore';
import { useChatStore } from '../stores/chatStore';
import type { Message } from '../types';
import { isProtectedProject } from './scope';
import { useTeamStore } from './store';

/** How much of the chat so far is repeated to the team, so a follow-up question makes sense. */
const HISTORY_CHARS = 2400;

export function teamChatTask(history: Pick<Message, 'role' | 'content'>[], question: string): string {
  const lines = history.filter((m) => (m.role === 'user' || m.role === 'assistant') && m.content.trim())
    .map((m) => `${m.role === 'user' ? 'Person' : 'Team'}: ${m.content.trim()}`);
  const earlier = lines.join('\n\n').slice(-HISTORY_CHARS);
  return earlier ? `${question}\n\nThe conversation so far, for context:\n${earlier}` : question;
}

/** Opens a chat with this team, in a project when given. Returns the chat id, or a reason it cannot be opened. */
export function openTeamChat(teamId: string, projectId?: string): { id: string } | { reason: string } {
  const team = useTeamStore.getState().teams.find((t) => t.id === teamId);
  if (!team) return { reason: 'This team no longer exists.' };
  const owner = projectId ?? team.projectId;
  if (isProtectedProject(owner)) return { reason: 'Team chats are off in locked projects, because team members may use tools.' };
  const chats = useChatStore.getState();
  const id = chats.createConversation(useAppStore.getState().activeModelId ?? '', `${team.name} chat`, owner);
  chats.setConversationTeam(id, teamId);
  return { id };
}

/** The team already made from a preset for this project, or a new one. */
export function teamForPreset(presetId: string, projectId?: string): string | undefined {
  const store = useTeamStore.getState();
  const existing = store.teams.find((t) => t.presetId === presetId && t.projectId === projectId);
  if (existing) return existing.id;
  const made = store.createFromPreset(presetId);
  if (!made) return undefined;
  if (projectId) store.saveTeam({ ...made, projectId });
  return made.id;
}
